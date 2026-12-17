// Battleships on a 10×10 sea. Each side hides its five ships, one move per ship, then they take turns
// firing at each other's sea. The mode decides how many shots a turn gets.
//
// Moves 0–99 are shots: a cell of the other side's sea, left to right and top to bottom.
// Moves 100–299 place the side's next ship (in FLEET order): 100 + cell × 2 + (0 across, 1 down), the
// cell being its left or top end.
//
// On two phones both fleets are in the shared list of moves; the board screen just doesn't show the
// other one until it's sunk or the game is over. Fine in a family.
import { other, pickFrom, type Level, type Rules, type Side } from './rules';

export const SIZE = 10;
export const CELLS = SIZE * SIZE;
export const FLEET = [
  { name: 'Titanic', len: 5 },
  { name: 'Battleship', len: 4 },
  { name: 'Cruiser', len: 3 },
  { name: 'Submarine', len: 3 },
  { name: 'Destroyer', len: 2 },
] as const;
const PLACE = 100;

/**
 * - `streak`: keep firing until you miss.
 * - `salvo`: one shot for every ship you still have afloat.
 * - `one`: one shot a turn.
 */
export type Mode = 'streak' | 'salvo' | 'one';

export interface Ship {
  /** Its left or top end. */
  at: number;
  down: boolean;
}

export interface Ships {
  first: Side;
  /** Each side's ships placed so far, in FLEET order. */
  fleets: [Ship[], Ship[]];
  /** The cells each side has fired at (on the other side's sea), in order. */
  shots: [number[], number[]];
  /** Who fires next, once both fleets are out. */
  next: Side;
  /** Shots left in this turn (salvo; 1 otherwise). */
  left: number;
}

export type Mark = 'sea' | 'miss' | 'hit' | 'sunk';

/** How often the Easy bot goes after a ship it has hit (otherwise it fires anywhere). */
const EASY_FOLLOW = 0.2;
/** How often the Hard bot hunts like Medium for a shot instead of working the odds, so it can be beaten. */
const HARD_SLIP = 0.35;

export const placeMove = (ship: Ship): number => PLACE + ship.at * 2 + (ship.down ? 1 : 0);
export const isPlaceMove = (m: number): boolean => m >= PLACE;
const shipOf = (m: number): Ship => ({ at: (m - PLACE) >> 1, down: (m - PLACE) % 2 === 1 });

export function shipCells(ship: Ship, len: number): number[] {
  return Array.from({ length: len }, (_, i) => ship.at + i * (ship.down ? SIZE : 1));
}

/** Whether ship number `i` fits beside the ones before it. */
export function fits(fleet: Ship[], i: number, ship: Ship): boolean {
  const len = FLEET[i].len;
  const r = Math.floor(ship.at / SIZE);
  const c = ship.at % SIZE;
  if (ship.at < 0 || ship.at >= CELLS || (ship.down ? r + len > SIZE : c + len > SIZE)) return false;
  const taken = new Set(fleet.slice(0, i).flatMap((s, j) => shipCells(s, FLEET[j].len)));
  return shipCells(ship, len).every((x) => !taken.has(x));
}

/**
 * Ship number `i` turned the other way, nudged back along its new line if it would run off the sea, or
 * null when there's no room beside the others.
 */
export function turnShip(fleet: Ship[], i: number): Ship | null {
  const len = FLEET[i].len;
  const down = !fleet[i].down;
  const others = new Set(fleet.flatMap((s, j) => (j === i ? [] : shipCells(s, FLEET[j].len))));
  for (let back = 0; back < len; back++) {
    const ship = { at: fleet[i].at - back * (down ? SIZE : 1), down };
    const [r, c] = [Math.floor(ship.at / SIZE), ship.at % SIZE];
    const [r0, c0] = [Math.floor(fleet[i].at / SIZE), fleet[i].at % SIZE];
    // Nudging stays in the same column (down) or row (across).
    if (ship.at < 0 || (down ? c !== c0 || r + len > SIZE : r !== r0 || c + len > SIZE)) continue;
    if (shipCells(ship, len).every((x) => !others.has(x))) return ship;
  }
  return null;
}

/** Every way ship number `i` could go beside the ones before it. */
function spots(fleet: Ship[], i: number): Ship[] {
  const all: Ship[] = [];
  for (let at = 0; at < CELLS; at++) for (const down of [false, true]) if (fits(fleet, i, { at, down })) all.push({ at, down });
  return all;
}

/** A whole fleet: the ships in `fixed` stay put, the rest go anywhere they fit. */
export function randomFleet(fixed: Ship[], rand: () => number): Ship[] {
  const fleet = [...fixed];
  for (let i = fleet.length; i < FLEET.length; i++) fleet.push(pickFrom(spots(fleet, i), rand));
  return fleet;
}

/** Which ship of `fleet` is on `cell`, or -1. */
export function shipAt(fleet: Ship[], cell: number): number {
  return fleet.findIndex((s, i) => shipCells(s, FLEET[i].len).includes(cell));
}

/** The side still placing ships (the side going first does it first), or null once both are out. */
export function placing(s: Ships): Side | null {
  if (s.fleets[s.first].length < FLEET.length) return s.first;
  if (s.fleets[other(s.first)].length < FLEET.length) return other(s.first);
  return null;
}

/** Which of `side`'s ships are sunk. */
export function sunk(s: Ships, side: Side): boolean[] {
  const fired = new Set(s.shots[other(side)]);
  return s.fleets[side].map((ship, i) => shipCells(ship, FLEET[i].len).every((x) => fired.has(x)));
}

const afloat = (s: Ships, side: Side): number => FLEET.length - sunk(s, side).filter(Boolean).length;
const lost = (s: Ships, side: Side): boolean => s.fleets[side].length === FLEET.length && afloat(s, side) === 0;

/** What the other side can see of `side`'s sea: where it fired, and what it hit or sank. */
export function marks(s: Ships, side: Side): Mark[] {
  const fleet = s.fleets[side];
  const down = sunk(s, side);
  const out: Mark[] = Array(CELLS).fill('sea');
  for (const x of s.shots[other(side)]) {
    const i = shipAt(fleet, x);
    out[x] = i < 0 ? 'miss' : down[i] ? 'sunk' : 'hit';
  }
  return out;
}

function result(s: Ships): Side | null {
  if (placing(s) !== null) return null;
  return lost(s, 1) ? 0 : lost(s, 0) ? 1 : null;
}

const rc = (x: number) => [Math.floor(x / SIZE), x % SIZE];
const at = (r: number, c: number) => (r >= 0 && r < SIZE && c >= 0 && c < SIZE ? r * SIZE + c : -1);
const neighbors = (x: number): number[] => {
  const [r, c] = rc(x);
  return [at(r - 1, c), at(r + 1, c), at(r, c - 1), at(r, c + 1)].filter((y) => y >= 0);
};

/** Next to hits not yet sunk: past the ends of a line of hits if there is one, otherwise all around. */
function followUps(seen: Mark[]): number[] {
  const hits = seen.flatMap((m, x) => (m === 'hit' ? [x] : []));
  const ends = new Set<number>();
  for (const x of hits) {
    const [r, c] = rc(x);
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      if (seen[at(r + dr, c + dc)] !== 'hit' && seen[at(r - dr, c - dc)] !== 'hit') continue;
      // Walk both ways along the line to the first cell that isn't a hit.
      for (const sign of [1, -1]) {
        let k = 1;
        while (seen[at(r + sign * k * dr, c + sign * k * dc)] === 'hit') k++;
        const y = at(r + sign * k * dr, c + sign * k * dc);
        if (y >= 0 && seen[y] === 'sea') ends.add(y);
      }
    }
  }
  if (ends.size) return [...ends];
  return [...new Set(hits.flatMap(neighbors))].filter((y) => seen[y] === 'sea');
}

/** For each cell, how many ways the ships still afloat could cover it (hits count for a lot). */
function odds(seen: Mark[], lens: number[]): number[] {
  const weight = Array(CELLS).fill(0);
  const anyHit = seen.includes('hit');
  for (const len of lens) {
    for (let x = 0; x < CELLS; x++) {
      for (const down of [false, true]) {
        const [r, c] = rc(x);
        if (down ? r + len > SIZE : c + len > SIZE) continue;
        const cells = shipCells({ at: x, down }, len);
        if (cells.some((y) => seen[y] === 'miss' || seen[y] === 'sunk')) continue;
        const covers = cells.filter((y) => seen[y] === 'hit').length;
        if (anyHit && !covers) continue;
        const w = anyHit ? covers * covers : 1;
        for (const y of cells) if (seen[y] === 'sea') weight[y] += w;
      }
    }
  }
  return weight;
}

export function ships(mode: Mode): Rules<Ships> {
  const shotsFor = (s: Ships, side: Side) => (mode === 'salvo' ? afloat(s, side) : 1);
  const turn = (s: Ships): Side | null => (result(s) !== null ? null : placing(s) ?? s.next);

  function legal(s: Ships): number[] {
    if (result(s) !== null) return [];
    const p = placing(s);
    if (p !== null) return spots(s.fleets[p], s.fleets[p].length).map(placeMove);
    const fired = new Set(s.shots[s.next]);
    return Array.from({ length: CELLS }, (_, x) => x).filter((x) => !fired.has(x));
  }

  function apply(s: Ships, m: number): Ships {
    const p = placing(s);
    if (p !== null) {
      const fleets: Ships['fleets'] = [...s.fleets];
      fleets[p] = [...fleets[p], shipOf(m)];
      const t = { ...s, fleets };
      return placing(t) === null ? { ...t, next: s.first, left: shotsFor(t, s.first) } : t;
    }
    const me = s.next;
    const shots: Ships['shots'] = [...s.shots];
    shots[me] = [...shots[me], m];
    const t = { ...s, shots };
    const hit = shipAt(s.fleets[other(me)], m) >= 0;
    const again = mode === 'streak' ? hit : mode === 'salvo' ? s.left > 1 : false;
    if (again) return { ...t, left: mode === 'salvo' ? s.left - 1 : 1 };
    return { ...t, next: other(me), left: shotsFor(t, other(me)) };
  }

  function bot(s: Ships, level: Level, rand: () => number): number {
    const all = legal(s);
    if (placing(s) !== null) return pickFrom(all, rand);
    const foe = other(s.next);
    const seen = marks(s, foe);
    const next = followUps(seen);
    if (level === 'easy') return pickFrom(next.length && rand() < EASY_FOLLOW ? next : all, rand);
    if (level === 'medium' || rand() < HARD_SLIP) return pickFrom(next.length ? next : all, rand);
    const down = sunk(s, foe);
    const weight = odds(seen, FLEET.flatMap((f, i) => (down[i] ? [] : [f.len])));
    const best = Math.max(...all.map((x) => weight[x]));
    return pickFrom(best > 0 ? all.filter((x) => weight[x] === best) : all, rand);
  }

  return {
    start: (first) => ({ first, fleets: [[], []], shots: [[], []], next: first, left: 1 }),
    turn,
    legal,
    apply,
    /** Ships each side has sunk. */
    score: (s) => [sunk(s, 1).filter(Boolean).length, sunk(s, 0).filter(Boolean).length],
    result,
    bot,
  };
}
