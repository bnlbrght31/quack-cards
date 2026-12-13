import { describe, expect, it } from 'vitest';
import { brainFor, chooseAction, willQuack, type Brain } from './ai';
import { makeDeck, type Card, type Color } from './cards';
import { apply, newGame, type GameState } from './game';
import { createRng } from './rng';

const BRAINS: Brain[] = ['easy', 'medium', 'hard', 'partner'];

let nextId = 2000;
const n = (color: Color, value: number): Card => ({ id: nextId++, color, kind: 'num', value });
const wild4 = (): Card => ({ id: nextId++, color: null, kind: 'wild4' });

function table(over: Partial<GameState>): GameState {
  return {
    hands: [[n('green', 1), n('green', 2)], [n('green', 3), n('green', 4)], [n('yellow', 6), n('yellow', 7)], [n('blue', 8), n('blue', 9)]],
    deck: Array.from({ length: 20 }, (_, i) => n('green', i % 10)),
    discard: [n('red', 5)],
    color: 'red',
    turn: 1,
    dir: 1,
    pending: 0,
    pendingKind: null,
    lastWild4: null,
    drawn: null,
    quacked: [false, false, false, false],
    unquacked: null,
    winner: null,
    rngState: 1,
    ...over,
  };
}

describe('brainFor', () => {
  it('seat 2 is the honest partner, opponents use the difficulty', () => {
    expect(brainFor(2, 'easy')).toBe('partner');
    expect(brainFor(1, 'hard')).toBe('hard');
    expect(brainFor(3, 'medium')).toBe('medium');
  });
});

describe('chooseAction', () => {
  it('every brain only returns legal actions', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rand = createRng(seed * 7);
      let s = newGame(seed);
      for (let step = 0; step < 600 && s.winner === null; step++) {
        const brain = BRAINS[Math.floor(rand() * BRAINS.length)];
        const action = chooseAction(s, s.turn, brain, rand);
        s = apply(s, action).state; // throws IllegalAction if not legal
        if (s.unquacked !== null) s = apply(s, { type: 'catch' }).state;
      }
    }
  }, 60_000);

  it('easy never bluffs wild4', () => {
    const w4 = wild4();
    const s = table({ hands: [[], [w4, n('red', 3)], [n('red', 1)], [n('blue', 1)]] });
    for (let seed = 1; seed <= 200; seed++) {
      const a = chooseAction(s, 1, 'easy', createRng(seed));
      expect(a.type === 'play' && a.cardId === w4.id).toBe(false);
    }
  });

  it('easy never challenges', () => {
    const s = table({ pending: 4, pendingKind: 'wild4', lastWild4: { seat: 0, guilty: true, color: 'red' }, color: 'blue' });
    for (let seed = 1; seed <= 200; seed++) expect(chooseAction(s, 1, 'easy', createRng(seed)).type).not.toBe('challenge');
  });

  it('partner never bluffs a wild4, even when the next opponent is about to win', () => {
    const w4 = wild4();
    const s = table({ turn: 2, hands: [[n('blue', 1)], [n('blue', 2)], [w4, n('red', 3), n('blue', 4), n('blue', 6)], [n('blue', 7)]] });
    for (let seed = 1; seed <= 200; seed++) {
      const a = chooseAction(s, 2, 'partner', createRng(seed));
      expect(a.type === 'play' && a.cardId === w4.id).toBe(false);
    }
  });

  it('hard does not challenge when every card of that color is in sight', () => {
    // All 25 red cards sit in hard's hand, its partner's hand or the discard pile: the target can't have held red.
    const reds = makeDeck().filter((c) => c.color === 'red').map((c) => ({ ...c, id: c.id + 5000 }));
    const s = table({
      turn: 1,
      hands: [[n('blue', 1), n('blue', 2)], reds.slice(0, 10), [n('yellow', 1)], reds.slice(10, 20)],
      discard: [...reds.slice(20), wild4()],
      color: 'blue',
      pending: 4,
      pendingKind: 'wild4',
      lastWild4: { seat: 0, guilty: false, color: 'red' },
    });
    expect(chooseAction(s, 1, 'hard', createRng(3)).type).toBe('take');
  });

  it('hard challenges when the target almost surely held the color', () => {
    const big = Array.from({ length: 16 }, (_, i) => n(i % 2 ? 'blue' : 'green', i % 10));
    const s = table({
      turn: 1,
      hands: [big, [n('green', 1), n('green', 2)], [n('yellow', 1)], [n('yellow', 2)]],
      discard: [n('red', 5), wild4()],
      color: 'blue',
      pending: 4,
      pendingKind: 'wild4',
      lastWild4: { seat: 0, guilty: true, color: 'red' },
    });
    expect(chooseAction(s, 1, 'hard', createRng(3)).type).toBe('challenge');
  });
});

describe('willQuack', () => {
  it('easy forgets about 30% of the time, others always remember', () => {
    const rand = createRng(9);
    let forgot = 0;
    for (let i = 0; i < 2000; i++) if (!willQuack('easy', rand)) forgot++;
    expect(forgot / 2000).toBeGreaterThan(0.25);
    expect(forgot / 2000).toBeLessThan(0.35);
    for (const b of ['medium', 'hard', 'partner'] as const) expect(willQuack(b, rand)).toBe(true);
  });
});
