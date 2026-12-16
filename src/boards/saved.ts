// Board games in progress against a bot: one per player and game page, on this device only. They
// live beside the main save, not in it, so phones on an older version can't lose or choke on them.
import { FRIENDS, type FriendId } from '../engine/cards';
import type { KeyValue } from '../game/store';
import { gameDef, type GameId, type PageId } from './index';
import type { Level, Move, Side } from './rules';

export interface SavedBoard {
  game: GameId;
  level: Level;
  foe: FriendId;
  /** Who went first (0 = the kid). */
  first: Side;
  moves: Move[];
}

const KEY = 'qk-boards';
const FIRST_KEY = 'qk-boards-first';

type Tree<T> = Record<string, Record<string, T>>;
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isSide = (x: unknown): x is Side => x === 0 || x === 1;

function read<T>(kv: KeyValue, key: string): Tree<T> {
  try {
    const raw: unknown = JSON.parse(kv.get(key) ?? '{}');
    if (!isObj(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => isObj(v))) as Tree<T>;
  } catch {
    return {};
  }
}

function check(x: unknown, page: PageId): SavedBoard | null {
  if (!isObj(x)) return null;
  const g = gameDef(x.game);
  const ok =
    g?.page === page &&
    ['easy', 'medium', 'hard'].includes(x.level as string) &&
    (FRIENDS as readonly unknown[]).includes(x.foe) &&
    isSide(x.first) &&
    Array.isArray(x.moves) &&
    x.moves.every((m) => isObj(m) && isSide(m.seat) && Number.isInteger(m.m));
  return ok ? (x as unknown as SavedBoard) : null;
}

export function loadBoard(kv: KeyValue, playerId: string, page: PageId): SavedBoard | null {
  return check(read<unknown>(kv, KEY)[playerId]?.[page], page);
}

export function saveBoard(kv: KeyValue, playerId: string, page: PageId, board: SavedBoard | null): void {
  const all = read<SavedBoard>(kv, KEY);
  const mine = { ...all[playerId] };
  if (board) mine[page] = board;
  else delete mine[page];
  kv.set(KEY, JSON.stringify({ ...all, [playerId]: mine }));
}

/** Who goes first in a new game against a bot: the kid, then turn about. */
export function nextFirst(kv: KeyValue, playerId: string, page: PageId): Side {
  const all = read<Side>(kv, FIRST_KEY);
  const first: Side = all[playerId]?.[page] === 0 ? 1 : 0;
  kv.set(FIRST_KEY, JSON.stringify({ ...all, [playerId]: { ...all[playerId], [page]: first } }));
  return first;
}
