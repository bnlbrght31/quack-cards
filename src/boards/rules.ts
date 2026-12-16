// What every open-board game has in common. A game is who went first plus a list of moves; playing
// the list through the rules gives the board. Two phones share only that list, so they can't disagree.
import type { Difficulty } from '../engine/game';

export type Side = 0 | 1;
export type Level = Difficulty;

/** One move. What `m` means is up to the game (a square, a line). */
export interface Move {
  seat: Side;
  m: number;
}

export interface Rules<S> {
  start(first: Side): S;
  /** Whose move it is, or null when the game is over. */
  turn(s: S): Side | null;
  legal(s: S): number[];
  /** The board after the side to move plays `m` (a new object; `m` must be legal). */
  apply(s: S, m: number): S;
  score(s: S): [number, number];
  result(s: S): Side | 'tie' | null;
  /** What a computer player does for the side to move. */
  bot(s: S, level: Level, rand: () => number): number;
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);

/** One more move, or the same board if it isn't allowed (wrong side, taken spot, game over). */
export function step<S>(rules: Rules<S>, s: S, move: Move): S {
  return rules.turn(s) === move.seat && rules.legal(s).includes(move.m) ? rules.apply(s, move.m) : s;
}

export function replay<S>(rules: Rules<S>, first: Side, moves: Move[]): S {
  return moves.reduce((s, move) => step(rules, s, move), rules.start(first));
}

export const pickFrom = <T>(list: T[], rand: () => number): T => list[Math.floor(rand() * list.length)];
