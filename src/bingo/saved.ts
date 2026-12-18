// A bingo game in progress and the tap-my-own-squares switch: one per player, on this device only,
// beside the main save (like the board games).
import { FRIENDS, type FriendId } from '../engine/cards';
import type { KeyValue } from '../game/store';
import type { Level } from '../boards/rules';

export interface SavedBingo {
  seed: number;
  level: Level;
  /** The duck friends in seats 1–3. */
  friends: FriendId[];
  /** Game time so far (negative while "Get ready" is up). */
  ms: number;
  /** Squares the kid tapped (tap mode). */
  marks: number[];
}

const KEY = 'qk-bingo';
const TAP_KEY = 'qk-bingo-tap';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

function read(kv: KeyValue, key: string): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(kv.get(key) ?? '{}');
    return isObj(raw) ? raw : {};
  } catch {
    return {};
  }
}

function check(x: unknown): SavedBingo | null {
  if (!isObj(x)) return null;
  const ok =
    Number.isSafeInteger(x.seed) &&
    ['easy', 'medium', 'hard'].includes(x.level as string) &&
    Array.isArray(x.friends) &&
    x.friends.length === 3 &&
    x.friends.every((f) => (FRIENDS as readonly unknown[]).includes(f)) &&
    Number.isFinite(x.ms) &&
    Array.isArray(x.marks) &&
    x.marks.every((m) => Number.isInteger(m) && m >= 0 && m < 25);
  return ok ? (x as unknown as SavedBingo) : null;
}

export function loadBingo(kv: KeyValue, playerId: string): SavedBingo | null {
  return check(read(kv, KEY)[playerId]);
}

export function saveBingo(kv: KeyValue, playerId: string, game: SavedBingo | null): void {
  const all = read(kv, KEY);
  if (game) all[playerId] = game;
  else delete all[playerId];
  kv.set(KEY, JSON.stringify(all));
}

export const tapMode = (kv: KeyValue, playerId: string): boolean => read(kv, TAP_KEY)[playerId] === true;

export function setTapMode(kv: KeyValue, playerId: string, on: boolean): void {
  kv.set(TAP_KEY, JSON.stringify({ ...read(kv, TAP_KEY), [playerId]: on }));
}
