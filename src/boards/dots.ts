// Dots & Boxes on an n×n board of boxes (n is odd, so someone always has more). Draw a line; close a
// box and it's yours, with another turn. Moves are lines: first the ones going across, row by row
// (n in each of n+1 rows), then the ones going down, row by row (n+1 in each of n rows).
import { other, pickFrom, type Level, type Rules, type Side } from './rules';

export interface Dots {
  /** Who drew each line. */
  lines: (Side | null)[];
  /** Who owns each box. */
  boxes: (Side | null)[];
  next: Side;
}

/** How often the Hard bot gives boxes away without counting them first, so it can be beaten. */
const HARD_SLIP = 0.45;

export const lineCount = (n: number): number => 2 * n * (n + 1);

/** Where a line is, in box units from the board's top left corner. */
export function lineAt(n: number, m: number): { x: number; y: number; across: boolean } {
  const across = m < n * (n + 1);
  if (across) return { x: m % n, y: Math.floor(m / n), across };
  const k = m - n * (n + 1);
  return { x: k % (n + 1), y: Math.floor(k / (n + 1)), across };
}

/** The four lines around a box. */
function sides(n: number, box: number): number[] {
  const r = Math.floor(box / n);
  const c = box % n;
  const down = n * (n + 1) + r * (n + 1) + c;
  return [box, box + n, down, down + 1];
}

/** The open line a finger at (x, y) is pointing at, or null when it's off the board. */
export function nearestLine(n: number, x: number, y: number, open: number[]): number | null {
  const reach = 0.6;
  if (x < -reach || y < -reach || x > n + reach || y > n + reach) return null;
  let best: number | null = null;
  let bestDist = Infinity;
  for (const m of open) {
    const l = lineAt(n, m);
    const dx = l.across ? Math.max(l.x - x, 0, x - l.x - 1) : x - l.x;
    const dy = l.across ? y - l.y : Math.max(l.y - y, 0, y - l.y - 1);
    const dist = Math.hypot(dx, dy);
    if (dist < bestDist) [best, bestDist] = [m, dist];
  }
  return bestDist <= 1 ? best : null;
}

export function dots(n: number): Rules<Dots> {
  const around = Array.from({ length: n * n }, (_, b) => sides(n, b));
  const touching = Array.from({ length: lineCount(n) }, (_, m) => around.flatMap((s, b) => (s.includes(m) ? [b] : [])));

  const drawn = (s: Dots, b: number) => around[b].filter((m) => s.lines[m] !== null).length;
  const legal = (s: Dots) => s.lines.flatMap((l, m) => (l === null ? [m] : []));
  const closes = (s: Dots, m: number) => touching[m].filter((b) => drawn(s, b) === 3).length;
  const turn = (s: Dots): Side | null => (s.lines.includes(null) ? s.next : null);

  function apply(s: Dots, m: number): Dots {
    const lines = [...s.lines];
    lines[m] = s.next;
    const won = touching[m].filter((b) => drawn(s, b) === 3);
    return { lines, boxes: s.boxes.map((b, i) => (won.includes(i) ? s.next : b)), next: won.length ? s.next : other(s.next) };
  }

  const score = (s: Dots): [number, number] => [s.boxes.filter((b) => b === 0).length, s.boxes.filter((b) => b === 1).length];

  /** How many boxes the other side can take straight away if we draw `m`. */
  function gives(s: Dots, m: number): number {
    let t = apply(s, m);
    let count = 0;
    for (;;) {
      const take = legal(t).find((x) => closes(t, x) > 0);
      if (take === undefined) return count;
      count += closes(t, take);
      t = apply(t, take);
    }
  }

  function bot(s: Dots, level: Level, rand: () => number): number {
    const all = legal(s);
    const take = all.filter((m) => closes(s, m) > 0);
    if (level === 'easy') return pickFrom(take.length && rand() < 0.7 ? take : all, rand);
    if (take.length) return pickFrom(take, rand);
    const safe = all.filter((m) => touching[m].every((b) => drawn(s, b) < 2));
    if (safe.length) return pickFrom(safe, rand);
    if (level === 'medium' || rand() < HARD_SLIP) return pickFrom(all, rand);
    const cost = all.map((m) => ({ m, c: gives(s, m) }));
    const least = Math.min(...cost.map((x) => x.c));
    return pickFrom(cost.filter((x) => x.c === least), rand).m;
  }

  return {
    start: (first) => ({ lines: Array(lineCount(n)).fill(null), boxes: Array(n * n).fill(null), next: first }),
    turn,
    legal,
    apply,
    score,
    result(s) {
      if (turn(s) !== null) return null;
      const [a, b] = score(s);
      return a === b ? 'tie' : a > b ? 0 : 1;
    },
    bot,
  };
}
