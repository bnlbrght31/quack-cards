import { describe, expect, it } from 'vitest';
import type { Card, Color } from './cards';
import { IllegalAction, apply, canChallenge, cardPoints, legalPlays, newGame, teamPoints, type GameState } from './game';

let nextId = 1000;
const n = (color: Color, value: number): Card => ({ id: nextId++, color, kind: 'num', value });
const act = (color: Color, kind: 'skip' | 'reverse' | 'draw2'): Card => ({ id: nextId++, color, kind });
const wild = (): Card => ({ id: nextId++, color: null, kind: 'wild' });
const wild4 = (): Card => ({ id: nextId++, color: null, kind: 'wild4' });

/** A small hand-built table: seat 0 to play onto a red 5. */
function table(over: Partial<GameState> = {}): GameState {
  return {
    hands: [[n('red', 1), n('blue', 2)], [n('green', 3), n('green', 4)], [n('yellow', 6), n('yellow', 7)], [n('blue', 8), n('blue', 9)]],
    deck: Array.from({ length: 20 }, (_, i) => n('green', i % 10)),
    discard: [n('red', 5)],
    color: 'red',
    turn: 0,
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

const ids = (cards: Card[]) => cards.map((c) => c.id).sort();

describe('newGame', () => {
  it('deals 7 to each seat and starts on a number card', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = newGame(seed);
      expect(s.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
      expect(s.discard).toHaveLength(1);
      expect(s.discard[0].kind).toBe('num');
      expect(s.color).toBe(s.discard[0].color);
      expect(s.deck.length + 28 + 1).toBe(108);
      expect(s.turn).toBe(0);
    }
  });
});

describe('legal plays', () => {
  it('legal: matches color, matches number/symbol, wilds always', () => {
    const red1 = n('red', 1), blue5 = n('blue', 5), green2 = n('green', 2), w = wild(), w4 = wild4();
    const s = table({ hands: [[red1, blue5, green2, w, w4], [], [], []] });
    expect(ids(legalPlays(s, 0))).toEqual(ids([red1, blue5, w, w4]));
    const skipTop = table({ discard: [act('blue', 'skip')], color: 'blue', hands: [[act('red', 'skip'), n('red', 3)], [], [], []] });
    expect(legalPlays(skipTop, 0).map((c) => c.kind)).toEqual(['skip']);
  });

  it('nothing is legal for a seat whose turn it is not', () => {
    expect(legalPlays(table(), 1)).toEqual([]);
  });

  it('while a stack is pending, only draw2 (on draw2) or wild4 (on either) are legal', () => {
    const d2 = act('blue', 'draw2'), w4 = wild4();
    const s = table({ pending: 2, pendingKind: 'draw2', hands: [[n('red', 1), d2, w4, wild()], [], [], []] });
    expect(ids(legalPlays(s, 0))).toEqual(ids([d2, w4]));
  });

  it('draw2 cannot go on wild4', () => {
    const d2 = act('red', 'draw2'), w4 = wild4();
    const s = table({ pending: 4, pendingKind: 'wild4', lastWild4: { seat: 3, guilty: false, color: 'red' }, hands: [[d2, w4], [], [], []] });
    expect(ids(legalPlays(s, 0))).toEqual(ids([w4]));
  });
});

describe('stacking', () => {
  it('stacking adds up: draw2+draw2+wild4 → pending 8', () => {
    const a = act('red', 'draw2'), b = act('blue', 'draw2'), c = wild4();
    let s = table({ hands: [[a, n('red', 1)], [b, n('red', 2)], [c, n('red', 3)], [n('red', 4), n('red', 6)]] });
    s = apply(s, { type: 'play', seat: 0, cardId: a.id }).state;
    s = apply(s, { type: 'play', seat: 1, cardId: b.id }).state;
    s = apply(s, { type: 'play', seat: 2, cardId: c.id, color: 'green' }).state;
    expect(s.pending).toBe(8);
    expect(s.pendingKind).toBe('wild4');
    expect(s.turn).toBe(3);
    expect(s.color).toBe('green');
  });

  it('take draws the total and skips the taker', () => {
    const s = table({ pending: 6, pendingKind: 'draw2' });
    const { state, events } = apply(s, { type: 'take', seat: 0 });
    expect(state.hands[0]).toHaveLength(8);
    expect(state.pending).toBe(0);
    expect(state.pendingKind).toBeNull();
    expect(state.turn).toBe(1);
    expect(events).toContainEqual({ type: 'draw', seat: 0, count: 6, reason: 'stack' });
  });

  it('cannot draw a single card instead of taking a pending stack', () => {
    expect(() => apply(table({ pending: 2, pendingKind: 'draw2' }), { type: 'draw', seat: 0 })).toThrow(IllegalAction);
  });
});

describe('actions', () => {
  it('skip skips the next seat', () => {
    const sk = act('red', 'skip');
    const { state, events } = apply(table({ hands: [[sk, n('red', 1)], [], [], []] }), { type: 'play', seat: 0, cardId: sk.id });
    expect(state.turn).toBe(2);
    expect(events).toContainEqual({ type: 'skip', seat: 1 });
  });

  it('reverse flips dir', () => {
    const rv = act('red', 'reverse');
    const { state } = apply(table({ hands: [[rv, n('red', 1)], [], [], []] }), { type: 'play', seat: 0, cardId: rv.id });
    expect(state.dir).toBe(-1);
    expect(state.turn).toBe(3);
  });

  it('wild requires a color; color in play becomes it', () => {
    const w = wild();
    const s = table({ hands: [[w, n('red', 1)], [], [], []] });
    expect(() => apply(s, { type: 'play', seat: 0, cardId: w.id })).toThrow(IllegalAction);
    const { state } = apply(s, { type: 'play', seat: 0, cardId: w.id, color: 'blue' });
    expect(state.color).toBe('blue');
    expect(state.turn).toBe(1);
  });

  it('cannot play an illegal card', () => {
    const s = table();
    expect(() => apply(s, { type: 'play', seat: 0, cardId: s.hands[0][1].id })).toThrow(IllegalAction);
  });
});

describe('drawing', () => {
  it('draw 1: playable drawn card may be played', () => {
    const top = n('red', 9);
    const s = table({ hands: [[n('blue', 2)], [], [], []], deck: [n('green', 1), top] });
    const r = apply(s, { type: 'draw', seat: 0 });
    expect(r.state.drawn).toBe(top.id);
    expect(r.state.turn).toBe(0);
    expect(legalPlays(r.state, 0).map((c) => c.id)).toEqual([top.id]);
    const played = apply(r.state, { type: 'play', seat: 0, cardId: top.id }).state;
    expect(played.turn).toBe(1);
    expect(played.drawn).toBeNull();
  });

  it('draw 1: keep ends the turn', () => {
    const top = n('red', 9);
    const s = apply(table({ deck: [top] }), { type: 'draw', seat: 0 }).state;
    const kept = apply(s, { type: 'keep', seat: 0 }).state;
    expect(kept.turn).toBe(1);
    expect(kept.hands[0].map((c) => c.id)).toContain(top.id);
  });

  it('draw 1: unplayable ends the turn', () => {
    const s = apply(table({ deck: [n('green', 1)] }), { type: 'draw', seat: 0 }).state;
    expect(s.turn).toBe(1);
    expect(s.drawn).toBeNull();
  });

  it('only one draw per turn', () => {
    const s = apply(table({ deck: [n('red', 1), n('red', 2)] }), { type: 'draw', seat: 0 }).state;
    expect(() => apply(s, { type: 'draw', seat: 0 })).toThrow(IllegalAction);
  });

  it('reshuffles discard (minus top) into deck when empty', () => {
    const top = n('red', 5);
    const s = table({ deck: [], discard: [n('blue', 1), n('blue', 2), n('blue', 3), top] });
    const { state, events } = apply(s, { type: 'draw', seat: 0 });
    expect(events).toContainEqual({ type: 'reshuffle' });
    expect(state.discard).toEqual([top]);
    expect(state.deck.length + 1).toBe(3);
  });

  it('draws only what exists when deck+discard are short', () => {
    const s = table({ deck: [n('blue', 1)], discard: [n('blue', 2), n('red', 5)], pending: 8, pendingKind: 'draw2' });
    const { state, events } = apply(s, { type: 'take', seat: 0 });
    expect(state.hands[0]).toHaveLength(4);
    expect(events).toContainEqual({ type: 'draw', seat: 0, count: 2, reason: 'stack' });
    expect(state.turn).toBe(1);
  });
});

describe('challenge', () => {
  /** Seat 3 played a wild4 onto red while holding (guilty) or not holding (innocent) a red card. */
  function afterWild4(holdsRed: boolean): GameState {
    const w4 = wild4();
    const s = table({
      turn: 3,
      hands: [[n('green', 1), n('green', 2)], [], [], [w4, holdsRed ? n('red', 2) : n('blue', 2), n('blue', 3)]],
    });
    return apply(s, { type: 'play', seat: 3, cardId: w4.id, color: 'blue' }).state;
  }

  it('canChallenge only on a pending wild4 for the seat to move', () => {
    const s = afterWild4(true);
    expect(canChallenge(s, 0)).toBe(true);
    expect(canChallenge(s, 1)).toBe(false);
    expect(canChallenge(table({ pending: 2, pendingKind: 'draw2' }), 0)).toBe(false);
  });

  it('challenge guilty: wild4 player draws total, challenger keeps turn', () => {
    const { state, events } = apply(afterWild4(true), { type: 'challenge', seat: 0 });
    expect(state.hands[3]).toHaveLength(2 + 4);
    expect(state.hands[0]).toHaveLength(2);
    expect(state.turn).toBe(0);
    expect(state.pending).toBe(0);
    expect(events).toContainEqual({ type: 'challenge', seat: 0, target: 3, guilty: true, count: 4 });
  });

  it('challenge innocent: challenger draws total+2 and is skipped', () => {
    const { state, events } = apply(afterWild4(false), { type: 'challenge', seat: 0 });
    expect(state.hands[0]).toHaveLength(2 + 6);
    expect(state.turn).toBe(1);
    expect(events).toContainEqual({ type: 'challenge', seat: 0, target: 3, guilty: false, count: 6 });
  });

  it('challenge checks only the last wild4 in a stack', () => {
    // Seat 1 bluffs a wild4 (holds red), seat 2 stacks a wild4 honestly (no green), seat 3 challenges seat 2.
    const a = wild4(), b = wild4();
    let s = table({ turn: 1, hands: [[], [a, n('red', 1), n('red', 2)], [b, n('blue', 1), n('blue', 2)], [n('yellow', 1), n('yellow', 2)]] });
    s = apply(s, { type: 'play', seat: 1, cardId: a.id, color: 'green' }).state;
    s = apply(s, { type: 'play', seat: 2, cardId: b.id, color: 'yellow' }).state;
    const { state, events } = apply(s, { type: 'challenge', seat: 3 });
    expect(events).toContainEqual({ type: 'challenge', seat: 3, target: 2, guilty: false, count: 10 });
    expect(state.hands[3]).toHaveLength(12);
  });
});

describe('Quack!', () => {
  it('quack before playing to 1 card → no penalty', () => {
    const s = table();
    let r = apply(s, { type: 'quack', seat: 0 });
    expect(r.events).toContainEqual({ type: 'quack', seat: 0 });
    r = apply(r.state, { type: 'play', seat: 0, cardId: s.hands[0][0].id });
    expect(r.state.unquacked).toBeNull();
  });

  it('no quack → unquacked set → quack in the grace window clears it', () => {
    const s = table();
    const r = apply(s, { type: 'play', seat: 0, cardId: s.hands[0][0].id });
    expect(r.state.unquacked).toBe(0);
    const q = apply(r.state, { type: 'quack', seat: 0 });
    expect(q.state.unquacked).toBeNull();
  });

  it('no quack → catch draws 2', () => {
    const s = table();
    const r = apply(s, { type: 'play', seat: 0, cardId: s.hands[0][0].id });
    const c = apply(r.state, { type: 'catch' });
    expect(c.state.hands[0]).toHaveLength(3);
    expect(c.state.unquacked).toBeNull();
    expect(c.events).toContainEqual({ type: 'caught', seat: 0 });
    expect(c.events).toContainEqual({ type: 'draw', seat: 0, count: 2, reason: 'quack' });
  });

  it('catch with nobody to catch does nothing', () => {
    expect(apply(table(), { type: 'catch' }).events).toEqual([]);
  });

  it('cannot quack holding 3 or more cards', () => {
    const s = table({ hands: [[n('red', 1), n('red', 2), n('red', 3)], [], [], []] });
    expect(() => apply(s, { type: 'quack', seat: 0 })).toThrow(IllegalAction);
  });

  it('drawing clears an earlier quack', () => {
    let s = apply(table({ deck: [n('green', 1)] }), { type: 'quack', seat: 0 }).state;
    s = apply(s, { type: 'draw', seat: 0 }).state;
    expect(s.quacked[0]).toBe(false);
  });
});

describe('winning', () => {
  it('emptying a hand ends the game with that seat\'s team; last card can be an action', () => {
    const d2 = act('red', 'draw2');
    const s = table({ turn: 2, hands: [[n('red', 1)], [n('red', 2)], [d2], [n('red', 3)]], quacked: [false, false, true, false] });
    const { state, events } = apply(s, { type: 'play', seat: 2, cardId: d2.id });
    expect(state.winner).toBe(0);
    expect(state.hands[2]).toHaveLength(0);
    expect(events).toContainEqual({ type: 'win', team: 0, seat: 2 });
    expect(() => apply(state, { type: 'draw', seat: state.turn })).toThrow(IllegalAction);
  });
});

describe('turn order', () => {
  it('rejects actions out of turn', () => {
    const s = table();
    expect(() => apply(s, { type: 'play', seat: 1, cardId: s.hands[1][0].id })).toThrow(IllegalAction);
    expect(() => apply(s, { type: 'draw', seat: 2 })).toThrow(IllegalAction);
    expect(() => apply(s, { type: 'take', seat: 0 })).toThrow(IllegalAction);
    expect(() => apply(s, { type: 'keep', seat: 0 })).toThrow(IllegalAction);
    expect(() => apply(s, { type: 'challenge', seat: 0 })).toThrow(IllegalAction);
  });

  it('does not change the state it was given', () => {
    const s = table();
    const before = JSON.stringify(s);
    apply(s, { type: 'play', seat: 0, cardId: s.hands[0][0].id });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('points (for the game clock)', () => {
  it('numbers count their number, actions 20, wilds 50', () => {
    expect(cardPoints(n('red', 7))).toBe(7);
    expect(cardPoints(n('red', 0))).toBe(0);
    expect(cardPoints(act('blue', 'skip'))).toBe(20);
    expect(cardPoints(act('blue', 'reverse'))).toBe(20);
    expect(cardPoints(act('blue', 'draw2'))).toBe(20);
    expect(cardPoints(wild())).toBe(50);
    expect(cardPoints(wild4())).toBe(50);
  });

  it('adds up each team: seats 0+2 and 1+3', () => {
    const s = table({ hands: [[n('red', 1), wild()], [act('red', 'skip')], [n('blue', 9)], [n('green', 3), n('green', 4)]] });
    expect(teamPoints(s)).toEqual([60, 27]);
  });
});

describe('time up', () => {
  it('the team with fewer points wins', () => {
    const s = table({ hands: [[n('red', 1)], [wild()], [n('blue', 2)], [n('green', 3)]] });
    const { state, events } = apply(s, { type: 'timeUp' });
    expect(state.winner).toBe(0);
    expect(events).toEqual([{ type: 'timeUp', team: 0, points: [3, 53] }]);
  });

  it('a points tie goes to the team with fewer cards', () => {
    const s = table({ hands: [[n('red', 5), n('red', 5)], [n('blue', 9)], [n('blue', 1)], [n('green', 2)]] });
    expect(apply(s, { type: 'timeUp' }).state.winner).toBe(1);
  });

  it('a full tie goes to your team', () => {
    const s = table({ hands: [[n('red', 5)], [n('blue', 5)], [n('blue', 1)], [n('green', 1)]] });
    expect(apply(s, { type: 'timeUp' }).state.winner).toBe(0);
  });
});

describe('turn timeout', () => {
  it('draws one and passes, even when the drawn card could be played', () => {
    const s = table({ deck: [n('red', 9)] });
    const { state } = apply(s, { type: 'timeout', seat: 0 });
    expect(state.hands[0]).toHaveLength(3);
    expect(state.turn).toBe(1);
    expect(state.drawn).toBeNull();
  });

  it('takes a waiting stack', () => {
    const s = table({ pending: 4, pendingKind: 'draw2', discard: [act('red', 'draw2')] });
    const { state } = apply(s, { type: 'timeout', seat: 0 });
    expect(state.hands[0]).toHaveLength(6);
    expect(state.pending).toBe(0);
    expect(state.turn).toBe(1);
  });

  it('keeps a card already drawn this turn', () => {
    const drawnCard = n('red', 9);
    const s = table({ hands: [[n('blue', 2), drawnCard], [n('green', 3)], [n('yellow', 6)], [n('blue', 8)]], drawn: drawnCard.id });
    const { state } = apply(s, { type: 'timeout', seat: 0 });
    expect(state.hands[0]).toHaveLength(2);
    expect(state.turn).toBe(1);
  });

  it('only on your own turn', () => {
    expect(() => apply(table(), { type: 'timeout', seat: 1 })).toThrow(IllegalAction);
  });
});
