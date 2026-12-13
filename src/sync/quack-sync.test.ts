import { describe, expect, it, vi } from 'vitest';
import { newGame } from '../engine/game';
import { addPlayer, award, lifetimeCoins, setGame } from '../game/save';
import { SaveStore, type KeyValue } from '../game/store';
import { QuackSync, importFamilyPlayers, type QuackApi, type Reply } from './quack-sync';

const CODE = 'anchor-mango-puffin-27';
const T = '2026-12-13T10:00:00.000Z';

function memoryKv(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

const FAMILY_DOC = {
  version: 1,
  profiles: [
    { id: 'p-a', name: 'Ava', avatar: 'cow', editedAt: T },
    { id: 'p-b', name: 'Ben', avatar: 'mono', editedAt: T },
    { id: 'p-gone', name: 'Old', avatar: 'bull', editedAt: T },
  ],
  deleted: { 'p-gone': T },
  aliases: {},
};

/** A server holding one family: its Plushie Blast save and (once uploaded) a Quack! doc. */
class FakeServer implements QuackApi {
  quack: { version: number; doc: unknown } | null = null;
  family: unknown = FAMILY_DOC;
  offline = false;
  oldWorker = false;
  puts = 0;
  /** Simulate another device uploading just before our next PUT. */
  sneak: unknown = null;

  async getFamily(code: string): Promise<Reply> {
    if (this.offline) throw new Error('offline');
    if (code !== CODE) return { status: 404, error: 'not-found' };
    return { status: 200, version: 3, doc: this.family };
  }
  async getQuack(): Promise<Reply> {
    if (this.offline) throw new Error('offline');
    if (this.oldWorker) return { status: 404, error: 'no-route' };
    return this.quack ? { status: 200, ...this.quack } : { status: 404, error: 'not-found' };
  }
  async putQuack(_code: string, base: number, doc: unknown): Promise<Reply> {
    if (this.offline) throw new Error('offline');
    if (this.sneak) {
      this.quack = { version: (this.quack?.version ?? 0) + 1, doc: this.sneak };
      this.sneak = null;
    }
    const version = this.quack?.version ?? 0;
    if (base !== version) return { status: 409, version, doc: this.quack?.doc };
    this.puts++;
    this.quack = { version: version + 1, doc: structuredClone(doc) };
    return { status: 200, version: version + 1 };
  }
}

function setup(server = new FakeServer()) {
  const store = new SaveStore(memoryKv());
  const sync = new QuackSync(store, server, memoryKv());
  return { store, sync, server };
}

describe('importFamilyPlayers', () => {
  it('maps Plushie Blast profiles, skipping deleted ones', () => {
    expect(importFamilyPlayers(FAMILY_DOC)).toEqual([
      { id: 'p-a', name: 'Ava', avatar: 'cow', editedAt: T },
      { id: 'p-b', name: 'Ben', avatar: 'mono', editedAt: T },
    ]);
    expect(importFamilyPlayers(null)).toEqual([]);
    expect(importFamilyPlayers({ profiles: [{ id: 1 }] })).toEqual([]);
  });
});

describe('QuackSync', () => {
  it('link imports family players then uploads quack doc', async () => {
    const { store, sync, server } = setup();
    expect(await sync.link(CODE)).toBe('ok');
    expect(store.data.players.map((p) => p.name).sort()).toEqual(['Ava', 'Ben']);
    expect(sync.code).toBe(CODE);
    expect(sync.state.kind).toBe('ok');
    expect((server.quack?.doc as { players: unknown[] }).players).toHaveLength(2);
  });

  it('a same-named player made in Quack! before linking takes the family id', async () => {
    const { store, sync } = setup();
    store.update((s) => award(addPlayer(s, 'ava', 'cow', T, 'local-1'), 'local-1', 'hard'));
    await sync.link(CODE);
    const ava = store.data.players.find((p) => p.id === 'p-a');
    expect(ava).toBeDefined();
    expect(lifetimeCoins(ava!)).toBe(10000);
    expect(store.data.players).toHaveLength(2);
  });

  it('unknown code is not-found and links nothing', async () => {
    const { sync } = setup();
    expect(await sync.link('wrong-words-here-11')).toBe('not-found');
    expect(sync.code).toBeNull();
  });

  it('offline keeps local', async () => {
    const server = new FakeServer();
    server.offline = true;
    const { store, sync } = setup(server);
    store.update((s) => addPlayer(s, 'Zed', 'bull', T, 'z'));
    expect(await sync.link(CODE)).toBe('offline');
    expect(store.data.players.map((p) => p.id)).toEqual(['z']);
  });

  it('no-route reported (Worker not updated yet), code kept for later', async () => {
    const server = new FakeServer();
    server.oldWorker = true;
    const { sync } = setup(server);
    expect(await sync.link(CODE)).toBe('no-route');
    expect(sync.code).toBe(CODE);
    expect(sync.state.kind).toBe('waiting');
  });

  it('409 merges and retries', async () => {
    const server = new FakeServer();
    const a = setup(server);
    await a.sync.link(CODE);
    a.store.update((s) => award(s, 'p-a', 'hard'));
    // Another device earned coins for Ben and uploaded first.
    server.sneak = {
      version: 1,
      players: [{ ...a.store.data.players.find((p) => p.id === 'p-b')!, earned: { 'dev-other': 10 } }],
      deleted: {},
    };
    await a.sync.syncNow();
    const doc = server.quack!.doc as { players: { id: string; earned: Record<string, number> }[] };
    const ben = doc.players.find((p) => p.id === 'p-b')!;
    const ava = doc.players.find((p) => p.id === 'p-a')!;
    expect(ben.earned['dev-other']).toBe(10);
    expect(Object.values(ava.earned).reduce((x, y) => x + y, 0)).toBe(10000);
    expect(lifetimeCoins(a.store.data.players.find((p) => p.id === 'p-b')!)).toBe(10);
  });

  it('two devices end with the same leaderboard', async () => {
    const server = new FakeServer();
    const a = setup(server);
    const b = setup(server);
    await a.sync.link(CODE);
    await b.sync.link(CODE);
    a.store.update((s) => award(s, 'p-a', 'easy'));
    b.store.update((s) => award(s, 'p-b', 'hard'));
    await a.sync.syncNow();
    await b.sync.syncNow();
    await a.sync.syncNow();
    const coins = (st: SaveStore) => st.data.players.map((p) => [p.id, lifetimeCoins(p)]).sort();
    expect(coins(a.store)).toEqual([['p-a', 1000], ['p-b', 10000]]);
    expect(coins(b.store)).toEqual(coins(a.store));
  });

  it('saving a game in progress does not start a sync; earning coins does', async () => {
    const server = new FakeServer();
    let gets = 0;
    const getQuack = server.getQuack.bind(server);
    server.getQuack = async () => (gets++, getQuack());
    const { store, sync } = setup(server);
    await sync.link(CODE);
    vi.useFakeTimers();
    try {
      const before = gets;
      for (let i = 0; i < 5; i++) store.update((s) => setGame(s, 'p-a', { state: newGame(i), difficulty: 'easy', teammate: 'cow', opponents: ['mono', 'bull'] }));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(gets).toBe(before);
      store.update((s) => award(s, 'p-a', 'easy'));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(gets).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('unlink forgets the code but keeps players', async () => {
    const { store, sync } = setup();
    await sync.link(CODE);
    sync.unlink();
    expect(sync.code).toBeNull();
    expect(sync.state.kind).toBe('off');
    expect(store.data.players).toHaveLength(2);
  });
});
