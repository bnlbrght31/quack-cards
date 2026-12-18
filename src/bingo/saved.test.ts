import { describe, expect, it } from 'vitest';
import type { KeyValue } from '../game/store';
import { loadBingo, saveBingo, setTapMode, tapMode, type SavedBingo } from './saved';

function memory(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

const game: SavedBingo = { seed: 123, level: 'hard', friends: ['cow', 'mono', 'bull'], ms: 9000, marks: [0, 6] };

describe('a bingo game in progress', () => {
  it('is kept for each player and can be cleared', () => {
    const kv = memory();
    saveBingo(kv, 'p1', game);
    expect(loadBingo(kv, 'p1')).toEqual(game);
    expect(loadBingo(kv, 'p2')).toBeNull();
    saveBingo(kv, 'p1', null);
    expect(loadBingo(kv, 'p1')).toBeNull();
  });

  it('ignores junk', () => {
    const kv = memory();
    kv.set('qk-bingo', JSON.stringify({ p1: { ...game, level: 'impossible' } }));
    expect(loadBingo(kv, 'p1')).toBeNull();
    kv.set('qk-bingo', JSON.stringify({ p1: { ...game, marks: [99] } }));
    expect(loadBingo(kv, 'p1')).toBeNull();
    kv.set('qk-bingo', '{oops');
    expect(loadBingo(kv, 'p1')).toBeNull();
  });

  it('remembers the tap-my-own-squares switch for each kid (off to start)', () => {
    const kv = memory();
    expect(tapMode(kv, 'p1')).toBe(false);
    setTapMode(kv, 'p1', true);
    expect(tapMode(kv, 'p1')).toBe(true);
    expect(tapMode(kv, 'p2')).toBe(false);
  });
});
