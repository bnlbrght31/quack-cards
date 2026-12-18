// The Christmas challenge: win 10 Quack! games in a row (any level, solo or Play together) to put a
// tree on your picture. After a loss, coins can save the streak: 5,000, doubling with each save in
// the same run.
//
// The running streak lives on this device only (two phones playing at once can't be merged into
// one sequence). What must follow the player everywhere rides in `owned`: each save is an "item"
// whose id carries its price, so the balance charges it on every device and syncing two devices
// keeps both, and the tree is a free item.
import { balance, updatePlayer, type Player, type SaveData } from './save';
import { SAVE_PREFIX } from './shop';
import type { KeyValue } from './store';

export const STREAK_GOAL = 10;
/** The last day the challenge runs ('YYYY-MM-DD'); the tree stays after it. */
export const CHALLENGE_LAST_DAY = '2027-01-01';
export const XMAS_BADGE = 'badge-xmas-2026';
const FIRST_SAVE = 5000;
const KEY = 'qk-xmas';

export interface Streak {
  count: number;
  /** Saves bought in this run (sets the next price). */
  saves: number;
  /** A loss waiting for Save or Let it go. */
  pending: boolean;
}

const FRESH: Streak = { count: 0, saves: 0, pending: false };

export const challengeOn = (day: string): boolean => day <= CHALLENGE_LAST_DAY;
export const hasTree = (p: Player): boolean => !!p.owned[XMAS_BADGE];
export const savePrice = (s: Streak): number => FIRST_SAVE * 2 ** s.saves;

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown): number => (Number.isSafeInteger(x) && (x as number) >= 0 ? (x as number) : 0);

function readAll(kv: KeyValue): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(kv.get(KEY) ?? '{}');
    return isObj(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function loadStreak(kv: KeyValue, playerId: string): Streak {
  const x = readAll(kv)[playerId];
  if (!isObj(x)) return { ...FRESH };
  return { count: count(x.count), saves: count(x.saves), pending: x.pending === true };
}

function store(kv: KeyValue, playerId: string, s: Streak): void {
  kv.set(KEY, JSON.stringify({ ...readAll(kv), [playerId]: s }));
}

export function letGo(kv: KeyValue, playerId: string): void {
  store(kv, playerId, { ...FRESH });
}

/** Is the challenge still something this player is chasing today? */
export function chasing(p: Player, day: string): boolean {
  return challengeOn(day) && !hasTree(p);
}

/**
 * A Quack! game ended. A loss left open from before counts as letting it go. Ten wins in a row
 * adds the tree to the player's things. Nothing happens once the tree is earned or the challenge is over.
 */
export function countStreak(save: SaveData, kv: KeyValue, playerId: string, won: boolean, day: string): SaveData {
  const p = save.players.find((x) => x.id === playerId);
  if (!p || !chasing(p, day)) return save;
  let s = loadStreak(kv, playerId);
  if (s.pending) s = { ...FRESH };
  if (!won) {
    // Nothing to save with no wins yet: just start over.
    store(kv, playerId, s.count ? { ...s, pending: true } : { ...FRESH });
    return save;
  }
  s = { ...s, count: s.count + 1 };
  store(kv, playerId, s);
  if (s.count < STREAK_GOAL) return save;
  return updatePlayer(save, playerId, (x) => ({ ...x, owned: { ...x.owned, [XMAS_BADGE]: new Date().toISOString() } }));
}

/** Buy back the streak after a loss, or null when there's no loss to save or not enough coins. */
export function saveStreak(save: SaveData, kv: KeyValue, playerId: string, now: string): SaveData | null {
  const p = save.players.find((x) => x.id === playerId);
  const s = loadStreak(kv, playerId);
  const price = savePrice(s);
  if (!p || !s.pending || balance(p) < price) return null;
  store(kv, playerId, { ...s, saves: s.saves + 1, pending: false });
  return updatePlayer(save, playerId, (x) => ({ ...x, owned: { ...x.owned, [`${SAVE_PREFIX}${now}:${price}`]: now } }));
}
