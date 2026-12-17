import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import { GAMES } from './index';
import { dots, nearestLine } from './dots';
import { replay, type Level, type Rules, type Side } from './rules';
import { FLEET, marks, placeMove, placing, randomFleet, ships, sunk, type Ship } from './ships';
import { ttt } from './ttt';

/** Play moves in turn order from side `first`. */
const run = <S>(rules: Rules<S>, ms: number[], first: Side = 0): S => ms.reduce((s, m) => rules.apply(s, m), rules.start(first));

// The side that starts takes the top row in 5 moves.
const STARTER_WINS = [0, 3, 1, 4, 2];
// A drawn round (9 moves).
const DRAW = [0, 1, 2, 4, 3, 5, 7, 6, 8];
// The side that goes second wins (6 moves).
const SECOND_WINS = [0, 3, 1, 4, 8, 5];

describe('tic-tac-toe', () => {
  it('a line of three wins the round, and the other side starts the next', () => {
    const s = run(ttt, STARTER_WINS);
    expect(ttt.score(s)).toEqual([1, 0]);
    expect(s.rounds[0]).toMatchObject({ winner: 0, line: [0, 1, 2] });
    expect(ttt.turn(s)).toBe(1);
    expect(ttt.legal(s)).toHaveLength(9);
  });

  it('stops early once the other side cannot catch up', () => {
    const s = run(ttt, [...STARTER_WINS, ...SECOND_WINS, ...STARTER_WINS]);
    expect(ttt.score(s)).toEqual([3, 0]);
    expect(ttt.result(s)).toBe(0);
    expect(ttt.turn(s)).toBeNull();
    expect(ttt.legal(s)).toEqual([]);
  });

  it('five level rounds are a tie', () => {
    const s = run(ttt, [...DRAW, ...DRAW, ...DRAW, ...DRAW, ...DRAW]);
    expect(s.rounds).toHaveLength(5);
    expect(ttt.result(s)).toBe('tie');
  });

  it('one win and four draws wins the match', () => {
    const s = run(ttt, [...STARTER_WINS, ...DRAW, ...DRAW, ...DRAW]);
    expect(ttt.result(s)).toBeNull();
    expect(ttt.result(run(ttt, [...STARTER_WINS, ...DRAW, ...DRAW, ...DRAW, ...DRAW]))).toBe(0);
  });
});

describe('dots and boxes', () => {
  // 3×3: lines 0–11 go across (3 a row), 12–23 go down (4 a row).
  const d = dots(3);
  it('drawing the fourth side takes the box and another turn', () => {
    const s = run(d, [0, 3, 12, 13]);
    expect(s.boxes[0]).toBe(1);
    expect(d.score(s)).toEqual([0, 1]);
    expect(d.turn(s)).toBe(1);
  });

  it('one line can finish two boxes', () => {
    // Everything around boxes 0 and 1 except the line between them (13).
    const s = run(d, [0, 1, 3, 4, 12, 14, 13]);
    expect(d.score(s)).toEqual([2, 0]);
    expect(d.turn(s)).toBe(0);
  });

  it('a full board always has a winner', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rand = createRng(seed);
      let s = d.start(0);
      while (d.turn(s) !== null) s = d.apply(s, d.bot(s, 'easy', rand));
      expect(d.score(s)[0] + d.score(s)[1]).toBe(9);
      expect([0, 1]).toContain(d.result(s));
    }
  });

  it('finds the line nearest to a finger (in box units)', () => {
    const all = d.legal(d.start(0));
    expect(nearestLine(3, 0.5, 0.1, all)).toBe(0); // top edge of the first box
    expect(nearestLine(3, 0.95, 0.5, all)).toBe(13); // right edge of the first box
    expect(nearestLine(3, 0.5, 0.1, all.filter((m) => m !== 0))).toBe(12); // taken: the next nearest
    expect(nearestLine(3, 0.5, -0.4, all)).toBe(0); // a bit outside still counts
    expect(nearestLine(3, 0.5, -1, all)).toBeNull(); // off the board cancels
    expect(nearestLine(3, 1, 1, [])).toBeNull();
  });
});

describe('battleships', () => {
  // Five ships in rows 0–4 from the left edge: Titanic 0–4, Battleship 10–13, Cruiser 20–22, Submarine 30–32, Destroyer 40–41.
  const ROWS: Ship[] = [0, 10, 20, 30, 40].map((at) => ({ at, down: false }));
  const SHIP_CELLS = [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 30, 31, 32, 40, 41];
  const MISSES = [99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83];
  const placed = ROWS.map(placeMove);

  it('the side going first places its ships, then the other, then the first fires', () => {
    const g = ships('one');
    let s = g.start(1);
    expect(g.turn(s)).toBe(1);
    s = placed.reduce((t, m) => g.apply(t, m), s);
    expect(g.turn(s)).toBe(0);
    expect(placing(s)).toBe(0);
    s = placed.reduce((t, m) => g.apply(t, m), s);
    expect(placing(s)).toBeNull();
    expect(g.turn(s)).toBe(1);
    expect(g.legal(s)).toHaveLength(100);
  });

  it('a ship must fit on the sea and not cross another', () => {
    const g = ships('one');
    const s = g.apply(g.start(0), placeMove({ at: 0, down: false }));
    const legal = g.legal(s);
    expect(legal).not.toContain(placeMove({ at: 2, down: true })); // crosses the Titanic
    expect(legal).not.toContain(placeMove({ at: 17, down: false })); // the Battleship would run off the edge
    expect(legal).toContain(placeMove({ at: 16, down: false }));
    expect(legal).not.toContain(placeMove({ at: 70, down: true }));
    expect(legal).toContain(placeMove({ at: 60, down: true }));
  });

  const ready = (g: Rules<ReturnType<ReturnType<typeof ships>['start']>>) => [...placed, ...placed].reduce((t, m) => g.apply(t, m), g.start(0));

  it('one shot: the turn passes after every shot, hit or miss', () => {
    const g = ships('one');
    let s = g.apply(ready(g), 0);
    expect(marks(s, 1)[0]).toBe('hit');
    expect(g.turn(s)).toBe(1);
    s = g.apply(s, 99);
    expect(marks(s, 0)[99]).toBe('miss');
    expect(g.turn(s)).toBe(0);
  });

  it('hot streak: a hit fires again, a miss passes', () => {
    const g = ships('streak');
    let s = ready(g);
    for (const x of [40, 41, 0]) {
      s = g.apply(s, x);
      expect(g.turn(s)).toBe(0);
    }
    expect(sunk(s, 1)[4]).toBe(true);
    expect(marks(s, 1)[40]).toBe('sunk');
    expect(g.score(s)).toEqual([1, 0]);
    s = g.apply(s, 99);
    expect(g.turn(s)).toBe(1);
  });

  it('salvo: one shot for each ship still afloat', () => {
    const g = ships('salvo');
    let s = ready(g);
    // Five ships: five shots, sinking the Destroyer on the way.
    for (const x of [40, 41, 99, 98, 97]) {
      expect(g.turn(s)).toBe(0);
      s = g.apply(s, x);
    }
    expect(g.turn(s)).toBe(1);
    // The other side has lost one ship: four shots.
    for (const x of [99, 98, 97, 96]) {
      expect(g.turn(s)).toBe(1);
      s = g.apply(s, x);
    }
    expect(g.turn(s)).toBe(0);
  });

  it('sinking every ship wins', () => {
    const g = ships('one');
    let s = ready(g);
    SHIP_CELLS.forEach((x, i) => {
      expect(g.result(s)).toBeNull();
      s = g.apply(g.apply(s, x), MISSES[i]);
    });
    expect(g.result(s)).toBe(0);
    expect(g.turn(s)).toBeNull();
    expect(g.score(s)).toEqual([5, 0]);
  });

  it('a random fleet keeps the ships it was given and fits', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const fleet = randomFleet(ROWS.slice(0, 2), createRng(seed));
      expect(fleet.slice(0, 2)).toEqual(ROWS.slice(0, 2));
      const g = ships('one');
      const s = fleet.map(placeMove).reduce((t, m) => {
        expect(g.legal(t)).toContain(m);
        return g.apply(t, m);
      }, g.start(0));
      expect(s.fleets[0]).toHaveLength(FLEET.length);
    }
  });
});

describe('every game', () => {
  it('replay skips moves by the wrong side, on a taken spot, or nonsense', () => {
    const s = replay(ttt, 0, [{ seat: 0, m: 4 }, { seat: 0, m: 1 }, { seat: 1, m: 4 }, { seat: 1, m: 99 }, { seat: 1, m: 0 }]);
    expect(s.cells).toEqual([1, null, null, null, 0, null, null, null, null]);
    expect(ttt.turn(s)).toBe(0);
  });

  for (const g of Object.values(GAMES)) {
    it(`${g.id}: bots only make legal moves and games finish`, () => {
      for (const level of ['easy', 'medium', 'hard'] as const) {
        const rand = createRng(7);
        let s = g.rules.start(0);
        for (let n = 0; g.rules.turn(s) !== null; n++) {
          expect(n).toBeLessThan(300);
          const m = g.rules.bot(s, level, rand);
          expect(g.rules.legal(s)).toContain(m);
          s = g.rules.apply(s, m);
        }
        expect(g.rules.result(s)).not.toBeNull();
      }
    }, 60_000);

    it(`${g.id}: a Medium player usually beats Easy and sometimes beats Hard`, () => {
      const rate = (foe: Level, games: number) => {
        let wins = 0;
        for (let seed = 1; seed <= games; seed++) {
          const rand = createRng(seed * 977);
          let s = g.rules.start((seed % 2) as Side);
          for (let t = g.rules.turn(s); t !== null; t = g.rules.turn(s)) s = g.rules.apply(s, g.rules.bot(s, t === 0 ? 'medium' : foe, rand));
          if (g.rules.result(s) === 0) wins++;
        }
        return wins / games;
      };
      const easy = rate('easy', 200);
      const medium = rate('medium', 200);
      const hard = rate('hard', 400);
      console.log(`${g.id} wins for a Medium player — easy ${easy}, medium ${medium}, hard ${hard}`);
      expect(easy).toBeGreaterThan(0.55);
      expect(hard).toBeGreaterThanOrEqual(0.2);
      expect(hard).toBeLessThan(medium);
      expect(medium).toBeLessThan(easy);
    }, 120_000);
  }
});
