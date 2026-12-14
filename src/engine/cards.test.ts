import { describe, expect, it } from 'vitest';
import { COLORS, cardLabel, makeDeck, sortHand, type Card } from './cards';

describe('makeDeck', () => {
  const deck = makeDeck();

  it('has 108 cards with unique ids 0..107', () => {
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((c) => c.id)).size).toBe(108);
    expect(Math.min(...deck.map((c) => c.id))).toBe(0);
    expect(Math.max(...deck.map((c) => c.id))).toBe(107);
  });

  it('has one 0, two of each 1-9 and two of each action per color', () => {
    for (const color of COLORS) {
      const mine = deck.filter((c) => c.color === color);
      expect(mine).toHaveLength(25);
      expect(mine.filter((c) => c.kind === 'num' && c.value === 0)).toHaveLength(1);
      for (let v = 1; v <= 9; v++) expect(mine.filter((c) => c.kind === 'num' && c.value === v)).toHaveLength(2);
      for (const kind of ['skip', 'reverse', 'draw2'] as const) expect(mine.filter((c) => c.kind === kind)).toHaveLength(2);
    }
  });

  it('has 4 wild and 4 wild4 with no color', () => {
    expect(deck.filter((c) => c.kind === 'wild' && c.color === null)).toHaveLength(4);
    expect(deck.filter((c) => c.kind === 'wild4' && c.color === null)).toHaveLength(4);
  });
});

describe('cardLabel', () => {
  it('labels every kind', () => {
    expect(cardLabel({ id: 0, color: 'red', kind: 'num', value: 7 })).toBe('7');
    expect(cardLabel({ id: 0, color: 'red', kind: 'skip' })).toBe('⊘');
    expect(cardLabel({ id: 0, color: 'red', kind: 'reverse' })).toBe('⇄');
    expect(cardLabel({ id: 0, color: 'red', kind: 'draw2' })).toBe('+2');
    expect(cardLabel({ id: 0, color: null, kind: 'wild' })).toBe('W');
    expect(cardLabel({ id: 0, color: null, kind: 'wild4' })).toBe('+4');
  });
});

describe('sortHand', () => {
  const c = (id: number, color: Card['color'], kind: Card['kind'], value?: number): Card => (value === undefined ? { id, color, kind } : { id, color, kind, value });

  it('groups by color (red, yellow, green, blue, then wilds), numbers low to high, then actions', () => {
    const hand = [c(1, null, 'wild4'), c(2, 'blue', 'num', 3), c(3, 'red', 'draw2'), c(4, 'red', 'num', 7), c(5, null, 'wild'), c(6, 'yellow', 'skip'), c(7, 'red', 'num', 2), c(8, 'green', 'reverse'), c(9, 'yellow', 'num', 0)];
    expect(sortHand(hand).map((x) => x.id)).toEqual([7, 4, 3, 9, 6, 8, 2, 5, 1]);
  });

  it('leaves the given hand alone', () => {
    const hand = [c(1, 'blue', 'num', 1), c(2, 'red', 'num', 1)];
    sortHand(hand);
    expect(hand.map((x) => x.id)).toEqual([1, 2]);
  });
});
