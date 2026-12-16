import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyValue } from '../game/store';
import type { ClientMsg, RoomMsg } from '../engine/room-protocol';
import { RoomSession, TABLE_KEY, isPaid, loadSavedRoom, markPaid, paidKey, type SocketLike } from './room-session';
import { roomsApi } from './rooms-api';

function memoryKv(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  sent: ClientMsg[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(s: string) {
    this.sent.push(JSON.parse(s));
  }
  close() {
    this.closed = true;
    this.onclose?.();
  }
  // test helpers
  open() {
    this.onopen?.();
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  drop() {
    this.onclose?.();
  }
}

const ROOM: RoomMsg = { t: 'room', id: 'r1', code: 'duck42', you: 1, token: 'tok-1', maker: 0, level: 'easy', phase: 'lobby', seats: [null, null, null, null], gameNo: 0 };
const me = { name: 'Sam', avatar: 'cow' as const, playerId: 'p-sam' };

function session(kv = memoryKv(), make?: { level: 'easy' }) {
  return new RoomSession({ base: 'https://sync.example', family: 'otter-maple-river-11', room: 'duck42', me, make, kv, socket: (u) => new FakeSocket(u) });
}

beforeEach(() => {
  FakeSocket.all = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('RoomSession', () => {
  it('connects to the room over wss and says hello (with make the first time)', () => {
    session(undefined, { level: 'easy' });
    const ws = FakeSocket.all[0];
    expect(ws.url).toBe('wss://sync.example/v1/family/otter-maple-river-11/room/duck42');
    ws.open();
    expect(ws.sent[0]).toEqual({ t: 'hello', ...me, make: { level: 'easy' } });
  });

  it('a two-player table has its own address and its own saved seat', () => {
    const kv = memoryKv();
    const s = new RoomSession<{ t: 'table'; token: string }, { game: string }, { t: string }>({ base: 'https://sync.example', family: 'otter-maple-river-11', room: 'duck42', me, make: { game: 'ttt' }, kv, path: 'table', socket: (u) => new FakeSocket(u) });
    const ws = FakeSocket.all[0];
    expect(ws.url).toBe('wss://sync.example/v1/family/otter-maple-river-11/table/duck42');
    ws.open();
    expect(ws.sent[0]).toMatchObject({ make: { game: 'ttt' } });
    ws.receive({ t: 'table', token: 'tok-9' });
    expect(loadSavedRoom(kv, TABLE_KEY)?.token).toBe('tok-9');
    expect(loadSavedRoom(kv)).toBeNull();
    s.leave();
    expect(loadSavedRoom(kv, TABLE_KEY)).toBeNull();
  });

  it('pause drops the connection and stays off until kick', () => {
    const s = session();
    FakeSocket.all[0].open();
    s.pause();
    expect(FakeSocket.all[0].closed).toBe(true);
    expect(s.connected).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    s.kick();
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('remembers its seat token and uses it when it reconnects', () => {
    const kv = memoryKv();
    const s = session(kv, { level: 'easy' });
    const seen: unknown[] = [];
    s.subscribe((m) => seen.push(m));
    FakeSocket.all[0].open();
    FakeSocket.all[0].receive(ROOM);
    expect(s.last).toEqual(ROOM);
    expect(loadSavedRoom(kv)).toEqual({ family: 'otter-maple-river-11', room: 'duck42', token: 'tok-1', playerId: 'p-sam' });
    FakeSocket.all[0].drop();
    expect(seen).toContainEqual({ t: 'status', connected: false });
    vi.advanceTimersByTime(1000);
    const again = FakeSocket.all[1];
    again.open();
    expect(again.sent[0]).toEqual({ t: 'hello', ...me, token: 'tok-1' });
  });

  it('waits longer after each failed try, up to 8 seconds', () => {
    session();
    for (const wait of [1000, 2000, 4000, 8000, 8000]) {
      const n = FakeSocket.all.length;
      FakeSocket.all[n - 1].drop();
      vi.advanceTimersByTime(wait - 1);
      expect(FakeSocket.all.length).toBe(n);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all.length).toBe(n + 1);
    }
  });

  it('a room that is gone ends the session and forgets it', () => {
    const kv = memoryKv();
    const s = session(kv);
    const seen: unknown[] = [];
    s.subscribe((m) => seen.push(m));
    FakeSocket.all[0].open();
    FakeSocket.all[0].receive(ROOM);
    FakeSocket.all[0].receive({ t: 'gone', why: 'closed' });
    FakeSocket.all[0].drop();
    vi.advanceTimersByTime(20_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(loadSavedRoom(kv)).toBeNull();
    expect(seen).toContainEqual({ t: 'gone', why: 'closed' });
  });

  it('leaving says so, stops, and forgets the room', () => {
    const kv = memoryKv();
    const s = session(kv);
    FakeSocket.all[0].open();
    FakeSocket.all[0].receive(ROOM);
    s.leave();
    expect(FakeSocket.all[0].sent.at(-1)).toEqual({ t: 'leave' });
    vi.advanceTimersByTime(20_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(loadSavedRoom(kv)).toBeNull();
  });

  it('kick reconnects right away (a phone back from sleep may hold a dead socket)', () => {
    const s = session();
    FakeSocket.all[0].open();
    s.kick();
    expect(FakeSocket.all[0].closed).toBe(true);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('messages sent while reconnecting are dropped, not queued (the room is the truth)', () => {
    const s = session();
    s.send({ t: 'start' });
    FakeSocket.all[0].open();
    expect(FakeSocket.all[0].sent.map((m) => m.t)).toEqual(['hello']);
  });
});

describe('paying for a room game once', () => {
  it('remembers which room games were paid', () => {
    const kv = memoryKv();
    const k = paidKey({ id: 'r1', gameNo: 2 }, 'p-sam');
    expect(isPaid(kv, k)).toBe(false);
    markPaid(kv, k);
    expect(isPaid(kv, k)).toBe(true);
    expect(isPaid(kv, paidKey({ id: 'r1', gameNo: 3 }, 'p-sam'))).toBe(false);
  });
});

describe('roomsApi', () => {
  it('lists, makes, and builds socket urls; a server without rooms says unsupported', async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('old-server')) return new Response('{"error":"no-route"}', { status: 404 });
      if (init?.method === 'POST') return new Response('{"room":"duck42"}', { status: 200 });
      return new Response('{"rooms":[{"code":"duck42","makerName":"Sam","humans":1,"phase":"lobby"}]}', { status: 200 });
    });
    const api = roomsApi('http://localhost:8787/', fetcher as unknown as typeof fetch);
    expect(await api.list('otter-maple-river-11')).toEqual([{ code: 'duck42', makerName: 'Sam', humans: 1, phase: 'lobby' }]);
    expect(await api.make('otter-maple-river-11', 'Sam')).toEqual({ room: 'duck42' });
    expect(api.socketUrl('otter-maple-river-11', 'duck42')).toBe('ws://localhost:8787/v1/family/otter-maple-river-11/room/duck42');
    const old = roomsApi('https://old-server', fetcher as unknown as typeof fetch);
    expect(await old.list('otter-maple-river-11')).toBeNull();
    expect(calls[1]).toBe('POST http://localhost:8787/v1/family/otter-maple-river-11/rooms');
  });
});
