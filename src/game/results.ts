// Every finished game, counted for the wins leaderboard: by game, bot level and who it was against,
// for all time and for each of the last month's days (so "last week" and "last month" can be added up).
//
// Like coins, each count is kept per device and only ever grows on that device, so syncing two copies
// takes the larger count for each device and nothing is lost or counted twice.
import type { FriendId } from '../engine/cards';
import type { Difficulty } from '../engine/game';
import { daysBefore } from './days';

/** The card game, or a board game's page (all its sizes and modes together). */
export type ResultGame = 'quack' | 'ttt' | 'dots' | 'ships' | 'bingo';
export const RESULT_GAMES: ResultGame[] = ['quack', 'ttt', 'dots', 'ships', 'bingo'];
/** How hard the bots were, or `people` for a board game on two phones (no bot to set). */
export type ResultLevel = Difficulty | 'people';
export const RESULT_LEVELS: ResultLevel[] = ['easy', 'medium', 'hard', 'people'];

/** Who a game was against: a bot (its friend id) or a person (`@` and their name). */
export type Opponent = FriendId | `@${string}`;
export const person = (name: string): Opponent => `@${name.replace(/[|,]/g, ' ').trim()}`;

/** [played, won], by device id. A tie is played but not won. */
export type Counts = Record<string, [number, number]>;
/** Counts by bucket (`game|level|opponent,opponent`). */
export type Buckets = Record<string, Counts>;

export interface Results {
  all: Buckets;
  /** 'YYYY-MM-DD' → that day's buckets, for the last RESULT_DAYS days. */
  days: Record<string, Buckets>;
}

/** Days kept for the period filters: enough for "last month". */
export const RESULT_DAYS = 31;
export const PERIOD_DAYS = { week: 7, month: 30 } as const;
export type Period = 'all' | keyof typeof PERIOD_DAYS;

export const emptyResults = (): Results => ({ all: {}, days: {} });

export interface Played {
  game: ResultGame;
  level: ResultLevel;
  against: Opponent[];
  won: boolean;
}

export const bucketKey = (p: Omit<Played, 'won'>): string => `${p.game}|${p.level}|${[...new Set(p.against)].sort().join(',')}`;

export function readBucket(key: string): Omit<Played, 'won'> | null {
  const [game, level, against] = key.split('|');
  if (!RESULT_GAMES.includes(game as ResultGame) || !RESULT_LEVELS.includes(level as ResultLevel) || against === undefined) return null;
  return { game: game as ResultGame, level: level as ResultLevel, against: against ? (against.split(',') as Opponent[]) : [] };
}

function bump(buckets: Buckets, key: string, dev: string, won: boolean): Buckets {
  const counts = buckets[key] ?? {};
  const [played, wins] = counts[dev] ?? [0, 0];
  return { ...buckets, [key]: { ...counts, [dev]: [played + 1, wins + (won ? 1 : 0)] } };
}

/** Drop the days more than RESULT_DAYS before `newest`. */
function recent(days: Results['days'], newest: string): Results['days'] {
  const cutoff = daysBefore(newest, RESULT_DAYS);
  return Object.fromEntries(Object.entries(days).filter(([day]) => day > cutoff));
}

/** One more finished game, counted on device `dev` on `day`. */
export function addResult(r: Results, dev: string, day: string, p: Played): Results {
  const key = bucketKey(p);
  return { all: bump(r.all, key, dev, p.won), days: recent({ ...r.days, [day]: bump(r.days[day] ?? {}, key, dev, p.won) }, day) };
}

function mergeBuckets(a: Buckets, b: Buckets): Buckets {
  const out: Buckets = { ...a };
  for (const [key, counts] of Object.entries(b)) {
    const merged: Counts = { ...out[key] };
    for (const [dev, [p, w]] of Object.entries(counts)) {
      const [hp, hw] = merged[dev] ?? [0, 0];
      merged[dev] = [Math.max(hp, p), Math.max(hw, w)];
    }
    out[key] = merged;
  }
  return out;
}

export function mergeResults(a: Results, b: Results): Results {
  const days: Results['days'] = { ...a.days };
  for (const [day, buckets] of Object.entries(b.days)) days[day] = mergeBuckets(days[day] ?? {}, buckets);
  const newest = Object.keys(days).sort().at(-1);
  return { all: mergeBuckets(a.all, b.all), days: newest ? recent(days, newest) : days };
}

// ---- reading saved data back -----------------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : null);

function parseBuckets(x: unknown): Buckets {
  const out: Buckets = {};
  if (!isObj(x)) return out;
  for (const [key, counts] of Object.entries(x)) {
    if (!readBucket(key) || !isObj(counts)) continue;
    const c: Counts = {};
    for (const [dev, v] of Object.entries(counts)) {
      if (!Array.isArray(v)) continue;
      const [p, w] = [count(v[0]), count(v[1])];
      if (p !== null && w !== null) c[dev] = [p, Math.min(w, p)];
    }
    out[key] = c;
  }
  return out;
}

export function parseResults(x: unknown): Results {
  if (!isObj(x)) return emptyResults();
  const days: Results['days'] = {};
  if (isObj(x.days)) for (const [day, b] of Object.entries(x.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(day)) days[day] = parseBuckets(b);
  return { all: parseBuckets(x.all), days };
}

// ---- the leaderboard ---------------------------------------------------------------------------

export interface ResultFilter {
  period: Period;
  /** null = any. */
  game: ResultGame | null;
  level: ResultLevel | null;
  against: Opponent | null;
}

export const ANY: ResultFilter = { period: 'all', game: null, level: null, against: null };

/** The buckets a period covers, ending `today`. */
function bucketsFor(r: Results, period: Period, today: string): Buckets[] {
  if (period === 'all') return [r.all];
  const from = daysBefore(today, PERIOD_DAYS[period] - 1);
  return Object.entries(r.days).flatMap(([day, b]) => (day >= from && day <= today ? [b] : []));
}

/** Games played and won that match the filter. */
export function tally(r: Results, f: ResultFilter, today: string): { played: number; won: number } {
  let played = 0;
  let won = 0;
  for (const buckets of bucketsFor(r, f.period, today)) {
    for (const [key, counts] of Object.entries(buckets)) {
      const b = readBucket(key);
      if (!b || (f.game && b.game !== f.game) || (f.level && b.level !== f.level) || (f.against && !b.against.includes(f.against))) continue;
      for (const [p, w] of Object.values(counts)) {
        played += p;
        won += w;
      }
    }
  }
  return { played, won };
}

/** Everyone anyone has played against, for the opponent filter. */
export function opponentsIn(all: Results[]): Opponent[] {
  const seen = new Set<Opponent>();
  for (const r of all) for (const key of Object.keys(r.all)) for (const o of readBucket(key)?.against ?? []) seen.add(o);
  return [...seen];
}

export interface WinsRow<P> {
  rank: number;
  player: P;
  played: number;
  won: number;
}

/** Most wins first, then the better win rate, then name. Players with no matching games go last, unranked (0). */
export function rankWins<P extends { name: string; results: Results }>(players: P[], f: ResultFilter, today: string): WinsRow<P>[] {
  const rate = (r: WinsRow<P>) => (r.played ? r.won / r.played : 0);
  const rows = players
    .map((player) => ({ rank: 0, player, ...tally(player.results, f, today) }))
    .sort((a, b) => b.won - a.won || rate(b) - rate(a) || b.played - a.played || a.player.name.localeCompare(b.player.name));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = !r.played ? 0 : prev && prev.played && prev.won === r.won && rate(prev) === rate(r) ? prev.rank : i + 1;
  });
  return rows;
}
