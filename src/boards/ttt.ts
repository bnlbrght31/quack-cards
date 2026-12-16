// Tic-tac-toe, played as a match: five rounds, the first move alternating, most round wins takes it.
// Moves are squares 0–8, left to right and top to bottom, carrying on from one round to the next.
import { other, pickFrom, type Level, type Rules, type Side } from './rules';

export const ROUNDS = 5;
export type Cell = Side | null;

export interface Round {
  cells: Cell[];
  winner: Side | null;
  line: number[] | null;
}

export interface Ttt {
  first: Side;
  /** Finished rounds. */
  rounds: Round[];
  /** The round being played (empty once the match is over). */
  cells: Cell[];
}

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
/** How often the Hard bot plays any old square: a perfect player could never be beaten. */
const HARD_SLIP = 0.2;

const empty = (): Cell[] => Array(9).fill(null);
const open = (cells: Cell[]): number[] => cells.flatMap((c, i) => (c === null ? [i] : []));
const lineOf = (cells: Cell[]): number[] | null => LINES.find(([a, b, c]) => cells[a] !== null && cells[a] === cells[b] && cells[a] === cells[c]) ?? null;
const put = (cells: Cell[], m: number, side: Side): Cell[] => cells.map((c, i) => (i === m ? side : c));

function wins(s: Ttt): [number, number] {
  return [s.rounds.filter((r) => r.winner === 0).length, s.rounds.filter((r) => r.winner === 1).length];
}

function over(s: Ttt): boolean {
  const [a, b] = wins(s);
  return s.rounds.length >= ROUNDS || Math.abs(a - b) > ROUNDS - s.rounds.length;
}

function turn(s: Ttt): Side | null {
  if (over(s)) return null;
  const played = 9 - open(s.cells).length;
  return (s.first + s.rounds.length + played) % 2 as Side;
}

const known = new Map<string, number>();

/** How good a board is for `me`, who moves next: 1 wins, 0 draws, -1 loses (best play by both). */
function value(cells: Cell[], me: Side): number {
  const key = cells.map((c) => (c === null ? '.' : c === me ? 'x' : 'o')).join('');
  const have = known.get(key);
  if (have !== undefined) return have;
  let best: number;
  if (lineOf(cells)) best = -1; // the other side just made it
  else {
    const spots = open(cells);
    best = spots.length ? Math.max(...spots.map((m) => -value(put(cells, m, me), other(me)))) : 0;
  }
  known.set(key, best);
  return best;
}

function bot(s: Ttt, level: Level, rand: () => number): number {
  const me = turn(s) as Side;
  const spots = open(s.cells);
  const winning = (side: Side) => spots.filter((m) => lineOf(put(s.cells, m, side)));
  if (level === 'easy') {
    const win = winning(me);
    return pickFrom(win.length && rand() < 0.5 ? win : spots, rand);
  }
  if (level === 'medium') {
    const win = winning(me);
    const block = winning(other(me));
    return pickFrom(win.length ? win : block.length ? block : spots, rand);
  }
  if (rand() < HARD_SLIP) return pickFrom(spots, rand);
  const rated = spots.map((m) => ({ m, v: -value(put(s.cells, m, me), other(me)) }));
  const best = Math.max(...rated.map((r) => r.v));
  return pickFrom(rated.filter((r) => r.v === best), rand).m;
}

export const ttt: Rules<Ttt> = {
  start: (first) => ({ first, rounds: [], cells: empty() }),
  turn,
  legal: (s) => (over(s) ? [] : open(s.cells)),
  apply(s, m) {
    const cells = put(s.cells, m, turn(s) as Side);
    const line = lineOf(cells);
    if (!line && open(cells).length) return { ...s, cells };
    return { ...s, rounds: [...s.rounds, { cells, winner: line ? cells[line[0]] : null, line }], cells: empty() };
  },
  score: wins,
  result(s) {
    if (!over(s)) return null;
    const [a, b] = wins(s);
    return a === b ? 'tie' : a > b ? 0 : 1;
  },
  bot,
};
