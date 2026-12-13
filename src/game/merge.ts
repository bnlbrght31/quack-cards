// Combining two copies of the save (this device's and the family's), so every device ends up with
// the same players, coins and unlocks no matter what order things happened in.
//
//   earned / wins  per-device counters: the larger of each (a device's own count only grows)
//   owned          union; the earlier purchase time wins
//   name, avatar   whichever was edited last
//   equipped       whichever was changed last
//   deleted        remembered; a deleted player never comes back
import { parsePlayer, type Player, type SaveData } from './save';

function maxEach(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

function earliestEach(a: Record<string, string>, b: Record<string, string>): Record<string, string> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = out[k] && out[k] < v ? out[k] : v;
  return out;
}

export function mergePlayer(a: Player, b: Player): Player {
  const named = b.editedAt > a.editedAt ? b : a;
  const dressed = b.equipped.at > a.equipped.at ? b : a;
  return {
    id: a.id,
    name: named.name,
    avatar: named.avatar,
    editedAt: named.editedAt,
    earned: maxEach(a.earned, b.earned),
    wins: maxEach(a.wins, b.wins),
    owned: earliestEach(a.owned, b.owned),
    equipped: { ...dressed.equipped },
  };
}

export function mergeSaves(local: SaveData, remote: SaveData): SaveData {
  const deleted = earliestEach(local.deleted, remote.deleted);
  const byId = new Map<string, Player>();
  for (const p of [...local.players, ...remote.players]) {
    if (deleted[p.id]) continue;
    const have = byId.get(p.id);
    byId.set(p.id, have ? mergePlayer(have, p) : p);
  }
  const games = { ...local.games };
  for (const id of Object.keys(games)) if (deleted[id]) delete games[id];
  return { ...local, players: [...byId.values()], deleted, games };
}

/** The part of the save that goes to the family copy: no device id, no games in progress. */
export function syncedPart(save: SaveData): { version: number; players: Player[]; deleted: Record<string, string> } {
  return { version: save.version, players: save.players, deleted: save.deleted };
}

/** A family copy downloaded from the server, read as carefully as a local save. */
export function readSynced(doc: unknown): SaveData | null {
  if (typeof doc !== 'object' || doc === null) return null;
  const d = doc as Record<string, unknown>;
  const players = Array.isArray(d.players) ? d.players.map(parsePlayer).filter((p): p is Player => p !== null) : [];
  const deleted: Record<string, string> = {};
  if (typeof d.deleted === 'object' && d.deleted !== null)
    for (const [k, v] of Object.entries(d.deleted)) if (typeof v === 'string') deleted[k] = v;
  return { version: 1, deviceId: '', players, deleted, games: {} };
}
