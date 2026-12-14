// A phone's connection to one Play together room. It keeps the WebSocket up (reconnecting with a
// growing wait when it drops), says hello with the seat token it was given so it gets its own seat
// back, and remembers the room so reopening the app goes straight back in. The room is the truth:
// nothing is queued while offline; on reconnect the room sends the whole picture again.
import type { FriendId } from '../engine/cards';
import type { Difficulty } from '../engine/game';
import type { ClientMsg, RoomMsg, ServerMsg } from '../engine/room-protocol';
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

export type SessionEvent = ServerMsg | { t: 'status'; connected: boolean };

const ROOM_KEY = 'qk-room';
const PAID_KEY = 'qk-room-paid';
const MAX_WAIT = 8000;

export function loadSavedRoom(kv: KeyValue): SavedRoom | null {
  try {
    const raw = kv.get(ROOM_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SavedRoom;
    return typeof s.family === 'string' && typeof s.room === 'string' && typeof s.playerId === 'string' ? s : null;
  } catch {
    return null;
  }
}

export const forgetRoom = (kv: KeyValue) => kv.set(ROOM_KEY, '');

export class RoomSession {
  last: RoomMsg | null = null;
  connected = false;
  private ws: SocketLike | null = null;
  private token: string | undefined;
  private wait = 1000;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private subs = new Set<(e: SessionEvent) => void>();
  private make: { level: Difficulty } | undefined;

  constructor(
    private o: {
      base: string;
      family: string;
      room: string;
      me: { name: string; avatar: FriendId; playerId: string };
      make?: { level: Difficulty };
      token?: string;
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

  subscribe(fn: (e: SessionEvent) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  send(msg: ClientMsg): void {
    if (!this.connected || !this.ws) return;
    try {
      this.ws.send(JSON.stringify(msg));
    } catch {
      // dropped: the room resends everything after a reconnect
    }
  }

  /** Leave the room for good (a bot takes the seat in a game) and forget it. */
  leave(): void {
    this.send({ t: 'leave' });
    this.stop();
    forgetRoom(this.o.kv);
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

  /** Stop connecting (e.g. a different player was chosen) but remember the room. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    ws?.close();
  }

  private emit(e: SessionEvent): void {
    for (const fn of [...this.subs]) fn(e);
  }

  private save(): void {
    const s: SavedRoom = { family: this.o.family, room: this.o.room, playerId: this.o.me.playerId, ...(this.token ? { token: this.token } : {}) };
    this.o.kv.set(ROOM_KEY, JSON.stringify(s));
  }

  private connect(): void {
    if (this.stopped) return;
    const url = roomsApi(this.o.base).socketUrl(this.o.family, this.o.room);
    const ws = (this.o.socket ?? ((u: string) => new WebSocket(u) as unknown as SocketLike))(url);
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      const hello: ClientMsg = this.token ? { t: 'hello', ...this.o.me, token: this.token } : { t: 'hello', ...this.o.me, ...(this.make ? { make: this.make } : {}) };
      ws.send(JSON.stringify(hello));
      this.emit({ t: 'status', connected: true });
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return;
      let msg: ServerMsg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (msg.t === 'room') {
        this.wait = 1000;
        this.make = undefined;
        if (msg.token && msg.token !== this.token) {
          this.token = msg.token;
          this.save();
        }
        this.last = msg;
      } else if (msg.t === 'gone') {
        this.stop();
        forgetRoom(this.o.kv);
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
