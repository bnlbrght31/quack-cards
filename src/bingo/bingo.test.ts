import { describe, expect, it } from 'vitest';
import { BINGO_COINS, CALL_MS, FREE, FRIEND_DELAY, callsAt, deal, friendClaims, hasLine, label, lineAt } from './bingo';

describe('QUACK bingo', () => {
  it('each column has its own numbers, all different, with a free middle', () => {
    for (const card of deal(7).cards) {
      expect(card).toHaveLength(25);
      expect(card[12]).toBe(FREE);
      for (let i = 0; i < 25; i++) {
        if (i === 12) continue;
        const col = i % 5;
        expect(card[i]).toBeGreaterThanOrEqual(col * 15 + 1);
        expect(card[i]).toBeLessThanOrEqual(col * 15 + 15);
      }
      expect(new Set(card).size).toBe(25);
    }
  });

  it('a seed always deals the same game, with four cards and every number called once', () => {
    const a = deal(42);
    expect(deal(42)).toEqual(a);
    expect(a.cards).toHaveLength(4);
    expect([...a.calls].sort((x, y) => x - y)).toEqual(Array.from({ length: 75 }, (_, i) => i + 1));
    expect(deal(43)).not.toEqual(a);
  });

  it('calls read Q-7 … K-75', () => {
    expect(label(7)).toBe('Q-7');
    expect(label(16)).toBe('U-16');
    expect(label(45)).toBe('A-45');
    expect(label(46)).toBe('C-46');
    expect(label(75)).toBe('K-75');
  });

  it('a number is called every 4 seconds from the start', () => {
    expect(CALL_MS).toBe(4000);
    expect(callsAt(-1)).toBe(0);
    expect(callsAt(0)).toBe(1);
    expect(callsAt(3999)).toBe(1);
    expect(callsAt(4000)).toBe(2);
    expect(callsAt(10_000_000)).toBe(75);
  });

  // Rows of a card: Q U A C K across.
  const card = [1, 16, 31, 46, 61, 2, 17, 32, 47, 62, 3, 18, FREE, 48, 63, 4, 19, 34, 49, 64, 5, 20, 35, 50, 65];

  it('a full row, column or diagonal is a line; the middle is always marked', () => {
    const marked = (nums: number[]) => (i: number) => card[i] === FREE || nums.includes(card[i]);
    expect(hasLine(card, marked([1, 16, 31, 46]))).toBe(false);
    expect(hasLine(card, marked([1, 16, 31, 46, 61]))).toBe(true); // top row
    expect(hasLine(card, marked([3, 18, 48, 63]))).toBe(true); // middle row, through the free square
    expect(hasLine(card, marked([31, 32, 34, 35]))).toBe(true); // A column
    expect(hasLine(card, marked([1, 17, 49, 65]))).toBe(true); // diagonal
    expect(hasLine(card, marked([61, 47, 19, 5]))).toBe(true); // other diagonal
  });

  it('knows on which call a self-marking card first has a line', () => {
    expect(lineAt(card, [99, 1, 16, 31, 46, 61, 2])).toBe(6);
    expect(lineAt(card, [3, 18, 48, 2, 63])).toBe(5);
  });

  it('friends call QUACK! a level-dependent moment after their line, earliest first', () => {
    expect(FRIEND_DELAY).toEqual({ easy: 8000, medium: 4000, hard: 1500 });
    expect(BINGO_COINS).toEqual({ easy: 500, medium: 2500, hard: 5000 });
    const d = deal(5);
    const claims = friendClaims(d, 'medium');
    expect(claims.map((c) => c.seat).sort()).toEqual([1, 2, 3]);
    for (const c of claims) expect(c.ms).toBe((lineAt(d.cards[c.seat], d.calls) - 1) * CALL_MS + 4000);
    expect(claims.map((c) => c.ms)).toEqual([...claims.map((c) => c.ms)].sort((a, b) => a - b));
  });
});
