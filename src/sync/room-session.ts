// A phone's connection to one Play together room (or a two-player table, with its own path and key). It keeps the WebSocket up (reconnecting with a
// growing wait when it drops), says hello with the seat token it was given so it gets its own seat
// back, and remembers the room so reopening the app goes straight back in. The room is the truth:
// nothing is queued while offline; on reconnect the room sends the whole picture again.
import type { FriendId } from '../engine/cards';
import type { Difficulty } from '../engine/game';
import type { ClientMsg, GoneMsg, RoomMsg } from '../engine/room-protocol';
import type { KeyValue } from '../game/store';
import { roomsApi } from './rooms-api';

export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}

export interface SavedRoom {
  family: string;
  room: string;
  token?: string;
  playerId: string;
}

export type SessionEvent<M = RoomMsg> = M | GoneMsg | { t: 'status'; connected: boolean };

export const ROOM_KEY = 'qk-room';
export const TABLE_KEY = 'qk-table';
const PAID_KEY = 'qk-room-paid';
const MAX_WAIT = 8000;

export function loadSavedRoom(kv: KeyValue, key = ROOM_KEY): SavedRoom | null {
  try {
    const raw = kv.get(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as SavedRoom;
    return typeof s.family === 'string' && typeof s.room === 'string' && typeof s.playerId === 'string' ? s : null;
  } catch {
    return null;
  }
}

export const forgetRoom = (kv: KeyValue, key = ROOM_KEY) => kv.set(key, '');

/** `M` is what the server sends, `Make` what a new room needs, `C` what the phone sends. */
export class RoomSession<M extends { t: string; token: string } = RoomMsg, Make = { level: Difficulty }, C extends { t: string } = ClientMsg> {
  last: M | null = null;
  connected = false;
  private ws: SocketLike | null = null;
  private token: string | undefined;
  private wait = 1000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private subs = new Set<(e: SessionEvent<M>) => void>();
  private make: Make | undefined;

  constructor(
    private o: {
      base: string;
      family: string;
      room: string;
      me: { name: string; avatar: FriendId; playerId: string };
      make?: Make;
      token?: string;
      /** Which kind of room this is on the server (default: a card game room). */
      path?: 'room' | 'table';
      kv: KeyValue;
      socket?: (url: string) => SocketLike;
    },
  ) {
    this.token = o.token;
    this.make = o.make;
    this.save();
    this.connect();
  }

  get room(): string {
    return this.o.room;
  }

  get playerId(): string {
    return this.o.me.playerId;
  }

  subscribe(fn: (e: SessionEvent<M>) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  send(msg: C): void {
    if (!this.connected || !this.ws) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // dropped: the room resends everything after a reconnect
    }
  }

  /** Leave the room for good (a bot takes the seat in a game) and forget it. */
  leave(): void {
    this.send({ t: 'leave' } as C);
    this.stop();
    forgetRoom(this.o.kv, this.key);
  }

  /** Reconnect now (back from sleep, a socket can look open but be dead). */
  kick(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    try {
      ws?.close();
    } catch {
      // already closed
    }
    this.wait = 1000;
    this.connect();
  }

  /** Drop the connection until `kick`, so the other player sees at once that this phone is away. */
  pause(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    ws?.close();
  }

  /** Stop connecting (e.g. a different player was chosen) but remember the room. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    ws?.close();
  }

  private get key(): string {
    return this.o.path === 'table' ? TABLE_KEY : ROOM_KEY;
  }

  private emit(e: SessionEvent<M>): void {
    for (const fn of [...this.subs]) fn(e);
  }

  private save(): void {
    const s: SavedRoom = { family: this.o.family, room: this.o.room, playerId: this.o.me.playerId, ...(this.token ? { token: this.token } : {}) };
    this.o.kv.set(this.key, JSON.stringify(s));
  }

  private connect(): void {
    if (this.stopped) return;
    const url = roomsApi(this.o.base).socketUrl(this.o.family, this.o.room, this.o.path);
    const ws = (this.o.socket ?? ((u: string) => new WebSocket(u) as unknown as SocketLike))(url);
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      const hello = this.token ? { t: 'hello', ...this.o.me, token: this.token } : { t: 'hello', ...this.o.me, ...(this.make ? { make: this.make } : {}) };
      ws.send(JSON.stringify(hello));
      this.emit({ t: 'status', connected: true });
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      let msg: M | GoneMsg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if ('token' in msg) {
        this.wait = 1000;
        this.make = undefined;
        if (msg.token && msg.token !== this.token) {
          this.token = msg.token;
          this.save();
        }
        this.last = msg;
      } else if (msg.t === 'gone') {
        this.stop();
        forgetRoom(this.o.kv, this.key);
      }
      this.emit(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.connected = false;
      this.emit({ t: 'status', connected: false });
      if (this.stopped) return;
      this.timer = setTimeout(() => this.connect(), this.wait);
      this.wait = Math.min(MAX_WAIT, this.wait * 2);
    };
  }
}

/** Identifies one game in one room for one player, so a win is only ever paid once. */
export const paidKey = (room: { id: string; gameNo: number }, playerId: string) => `${room.id}:${room.gameNo}:${playerId}`;

function paidList(kv: KeyValue): string[] {
  try {
    const raw = JSON.parse(kv.get(PAID_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const isPaid = (kv: KeyValue, key: string) => paidList(kv).includes(key);

export function markPaid(kv: KeyValue, key: string): void {
  kv.set(PAID_KEY, JSON.stringify([...paidList(kv).filter((k) => k !== key), key].slice(-100)));
}
