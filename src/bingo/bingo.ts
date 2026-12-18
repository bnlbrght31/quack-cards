// QUACK bingo: bingo with the columns spelled Q U A C K, and "QUACK!" instead of "Bingo!".
//
// One seed deals the whole game: four cards (seat 0 is the kid, 1–3 are duck friends) and the order
// the numbers are called in. Everything else follows from the seed, the level and the game clock, so
// a game is saved as a few numbers, and phones that share a seed play the same game (for rooms later).
import type { Level } from '../boards/rules';
import { createRng, shuffleInPlace } from '../engine/rng';

export const COLUMNS = 'QUACK';
/** The free middle square (Captain Quack). */
export const FREE = 0;
export const MIDDLE = 12;
export const SEATS = 4;
/** "Get ready" before the first call. */
export const READY_MS = 2500;
/** One call every 4 seconds; the first comes at game time 0. */
export const CALL_MS = 4000;
const TOTAL = 75;
/** How long a friend takes to notice their line and shout. */
export const FRIEND_DELAY: Record<Level, number> = { easy: 8000, medium: 4000, hard: 1500 };
export const BINGO_COINS: Record<Level, number> = { easy: 500, medium: 2500, hard: 5000 };

export interface Deal {
  /** SEATS cards of 25 numbers, row by row; index MIDDLE is FREE. */
  cards: number[][];
  /** 1–75 in calling order. */
  calls: number[];
}

const LINES: number[][] = [
  ...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
  ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);

export function deal(seed: number): Deal {
  const rand = createRng(seed);
  const cards = range(0, SEATS).map(() => {
    const cols = range(0, 5).map((c) => shuffleInPlace(rand, range(c * 15 + 1, 15)).slice(0, 5));
    const card = range(0, 25).map((i) => cols[i % 5][Math.floor(i / 5)]);
    card[MIDDLE] = FREE;
    return card;
  });
  return { cards, calls: shuffleInPlace(rand, range(1, TOTAL)) };
}

/** "Q-7". */
export const label = (n: number): string => `${COLUMNS[Math.floor((n - 1) / 15)]}-${n}`;

/** How many numbers have been called by game time `ms`. */
export const callsAt = (ms: number): number => (ms < 0 ? 0 : Math.min(TOTAL, Math.floor(ms / CALL_MS) + 1));

export function hasLine(card: number[], marked: (i: number) => boolean): boolean {
  return LINES.some((line) => line.every((i) => card[i] === FREE || marked(i)));
}

/** The squares of the first full line, for lighting it up (empty when there's none). */
export function lineOf(card: number[], marked: (i: number) => boolean): number[] {
  return LINES.find((line) => line.every((i) => card[i] === FREE || marked(i))) ?? [];
}

/** After how many calls a card that marks itself first has a line (always ≤ 75). */
export function lineAt(card: number[], calls: number[]): number {
  const called = new Set<number>();
  for (let k = 0; k < calls.length; k++) {
    called.add(calls[k]);
    if (hasLine(card, (i) => called.has(card[i]))) return k + 1;
  }
  return calls.length;
}

/** When each friend shouts QUACK! (game time), earliest first. */
export function friendClaims(d: Deal, level: Level): { seat: number; ms: number }[] {
  return range(1, SEATS - 1)
    .map((seat) => ({ seat, ms: (lineAt(d.cards[seat], d.calls) - 1) * CALL_MS + FRIEND_DELAY[level] }))
    .sort((a, b) => a.ms - b.ms || a.seat - b.seat);
}
