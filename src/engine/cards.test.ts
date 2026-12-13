import { describe, expect, it } from 'vitest';
import { COLORS, cardLabel, makeDeck } from './cards';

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
