// Family sync for Quack!: keeps this device's players, coins and unlocks merged with the family's
// copy on the Plushie Blast sync server, so the leaderboard covers every device.
//
// Linking uses the family code from Plushie Blast's Grown-ups screen. Quack! reads that family's
// Plushie Blast save once, to bring the kids' names and avatars over, then keeps its own document
// at /v1/family/:code/quack (game/merge.ts says how two copies combine). Offline play is never
// blocked: a failed sync just tries again later.
import { FRIENDS, type FriendId } from '../engine/cards';
import { mergeSaves, readSynced, syncedPart } from '../game/merge';
import { addPlayer, type Player, type SaveData } from '../game/save';
import { localKeyValue, type KeyValue, type SaveStore } from '../game/store';

const CODE_KEY = 'qk-family-code';
export const CODE_PATTERN = /^[a-z]{2,10}-[a-z]{2,10}-[a-z]{2,10}-\d{2}$/;

export type SyncState =
  | { kind: 'off' }
  | { kind: 'syncing' }
  | { kind: 'ok'; at: number }
  | { kind: 'offline'; at: number | null }
  /** Linked, but the server doesn't know Quack! yet (its Worker hasn't been updated). */
  | { kind: 'waiting' };

export type Reply = { status: number; version?: number; doc?: unknown; error?: string };

export interface QuackApi {
  getFamily(code: string): Promise<Reply>;
  getQuack(code: string): Promise<Reply>;
  putQuack(code: string, base: number, doc: unknown): Promise<Reply>;
}

export function httpApi(baseUrl: string): QuackApi {
  const root = baseUrl.replace(/\/$/, '');
  const call = async (path: string, init?: RequestInit): Promise<Reply> => {
    const res = await fetch(`${root}${path}`, { cache: 'no-store', ...init });
    const text = await res.text();
    let body: Record<string, unknown> = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // keep empty
    }
    return { status: res.status, ...body } as Reply;
  };
  const family = (code: string) => `/v1/family/${encodeURIComponent(code)}`;
  return {
    getFamily: (code) => call(family(code)),
    getQuack: (code) => call(`${family(code)}/quack`),
    putQuack: (code, base, doc) =>
      call(`${family(code)}/quack`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base, doc }) }),
  };
}

export type FamilyPlayer = Pick<Player, 'id' | 'name' | 'avatar' | 'editedAt'>;

/** The kids in a Plushie Blast family save (deleted and merged-away players left out). */
export function importFamilyPlayers(doc: unknown): FamilyPlayer[] {
  if (typeof doc !== 'object' || doc === null) return [];
  const d = doc as { profiles?: unknown; deleted?: unknown; aliases?: unknown };
  const gone = new Set([
    ...Object.keys(typeof d.deleted === 'object' && d.deleted ? d.deleted : {}),
    ...Object.keys(typeof d.aliases === 'object' && d.aliases ? d.aliases : {}),
  ]);
  if (!Array.isArray(d.profiles)) return [];
  const out: FamilyPlayer[] = [];
  for (const p of d.profiles as Record<string, unknown>[]) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || gone.has(p.id)) continue;
    if (!(FRIENDS as readonly string[]).includes(p.avatar as string)) continue;
    out.push({ id: p.id, name: p.name, avatar: p.avatar as FriendId, editedAt: typeof p.editedAt === 'string' ? p.editedAt : new Date(0).toISOString() });
  }
  return out;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Bring family players into the save. A player made in Quack! before linking whose name matches
 * a family kid becomes that kid (takes their id), so nobody shows up twice on the board.
 */
export function addFamilyPlayers(save: SaveData, family: FamilyPlayer[]): SaveData {
  const familyIds = new Set(family.map((f) => f.id));
  let out = save;
  for (const f of family) {
    if (out.deleted[f.id] || out.players.some((p) => p.id === f.id)) continue;
    const twin = out.players.find((p) => !familyIds.has(p.id) && sameName(p.name, f.name));
    if (twin) {
      const games = { ...out.games };
      if (games[twin.id]) {
        games[f.id] = games[twin.id];
        delete games[twin.id];
      }
      out = {
        ...out,
        games,
        players: out.players.map((p) => (p.id === twin.id ? { ...p, id: f.id, name: f.name, avatar: f.avatar, editedAt: f.editedAt } : p)),
      };
    } else {
      out = addPlayer(out, f.name, f.avatar, f.editedAt, f.id);
    }
  }
  return out;
}

/** JSON with keys sorted, so two equal documents always compare equal. */
function stableJson(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : v,
  );
}

export type LinkResult = 'ok' | 'not-found' | 'offline' | 'no-route';

export class QuackSync {
  state: SyncState;
  private listeners = new Set<(s: SyncState) => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private applying = false;
  private debounce: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private store: SaveStore,
    private api: QuackApi | null,
    private kv: KeyValue = localKeyValue,
  ) {
    this.state = this.code ? { kind: 'offline', at: null } : { kind: 'off' };
    // Only changes to the shared part (players, coins, unlocks) need a sync; the game in
    // progress is saved after every move and stays on this device.
    let shared = stableJson(syncedPart(store.data));
    store.onChange(() => {
      const now = stableJson(syncedPart(store.data));
      if (now === shared) return;
      shared = now;
      if (!this.applying) this.schedule();
    });
  }

  /** Whether this build knows where the sync server is. */
  get available(): boolean {
    return this.api !== null;
  }

  get code(): string | null {
    return this.kv.get(CODE_KEY) || null;
  }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(state: SyncState): void {
    this.state = state;
    for (const fn of this.listeners) fn(state);
  }

  /** Join the family with this Plushie Blast family code. */
  async link(rawCode: string): Promise<LinkResult> {
    const code = rawCode.trim().toLowerCase();
    if (!this.api || !CODE_PATTERN.test(code)) return this.api ? 'not-found' : 'offline';
    let family: Reply;
    try {
      family = await this.api.getFamily(code);
    } catch {
      return 'offline';
    }
    if (family.status === 404 || family.status === 410) return 'not-found';
    if (family.status !== 200) return 'offline';
    this.applying = true;
    this.store.update((s) => addFamilyPlayers(s, importFamilyPlayers(family.doc)));
    this.applying = false;
    this.kv.set(CODE_KEY, code);
    await this.syncNow();
    if (this.state.kind === 'waiting') return 'no-route';
    return this.state.kind === 'ok' ? 'ok' : 'offline';
  }

  /** Stop syncing on this device. Players and coins stay here; the family copy is untouched. */
  unlink(): void {
    clearTimeout(this.debounce);
    this.kv.set(CODE_KEY, '');
    this.set({ kind: 'off' });
  }

  /** Sync a few seconds after things go quiet. */
  schedule(): void {
    if (!this.code || !this.api) return;
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.syncNow(), 3000);
  }

  /** Sync right away (a sync already running finishes first, then one more runs). */
  syncNow(): Promise<void> {
    clearTimeout(this.debounce);
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.once();
        } while (this.again && this.code);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async once(): Promise<void> {
    const code = this.code;
    const api = this.api;
    if (!code || !api) return;
    const last = this.state.kind === 'ok' ? this.state.at : this.state.kind === 'offline' ? this.state.at : null;
    this.set({ kind: 'syncing' });
    try {
      let r = await api.getQuack(code);
      for (let attempt = 0; attempt < 5; attempt++) {
        if (r.status === 404 && r.error === 'no-route') {
          this.set({ kind: 'waiting' });
          return;
        }
        if (r.status === 410) {
          this.unlink();
          return;
        }
        if (r.status !== 200 && r.status !== 404 && r.status !== 409) throw new Error(`sync ${r.status}`);
        const base = r.status === 404 ? 0 : (r.version ?? 0);
        const remote = r.status === 404 ? null : readSynced(r.doc);
        this.applying = true;
        const merged = remote ? this.store.update((cur) => mergeSaves(cur, remote)) : this.store.data;
        this.applying = false;
        const payload = syncedPart(merged);
        if (remote && stableJson(payload) === stableJson(syncedPart(remote))) break; // nothing new to send
        r = await api.putQuack(code, base, payload);
        if (r.status === 200) break;
        // 409: someone uploaded first; r carries their copy. Merge it and try again.
      }
      this.set({ kind: 'ok', at: Date.now() });
    } catch {
      this.applying = false;
      this.set({ kind: 'offline', at: last });
    }
  }
}
