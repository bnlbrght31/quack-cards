import { describe, expect, it } from 'vitest';
import { loadBoard, nextFirst, saveBoard, type SavedBoard } from './saved';

function memoryKv() {
  const m = new Map<string, string>();
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) };
}
const BOARD: SavedBoard = { game: 'dots5', level: 'hard', foe: 'bull', first: 1, moves: [{ seat: 1, m: 4 }, { seat: 0, m: 9 }] };

describe('board games in progress', () => {
  it('are kept per player and per game page', () => {
    const kv = memoryKv();
    saveBoard(kv, 'p1', 'dots', BOARD);
    saveBoard(kv, 'p1', 'ttt', { ...BOARD, game: 'ttt', moves: [] });
    expect(loadBoard(kv, 'p1', 'dots')).toEqual(BOARD);
    expect(loadBoard(kv, 'p1', 'ttt')?.game).toBe('ttt');
    expect(loadBoard(kv, 'p2', 'dots')).toBeNull();
    saveBoard(kv, 'p1', 'dots', null);
    expect(loadBoard(kv, 'p1', 'dots')).toBeNull();
    expect(loadBoard(kv, 'p1', 'ttt')).not.toBeNull();
  });

  it('anything damaged loads as no game', () => {
    const kv = memoryKv();
    for (const bad of ['nope', '[]', '{"p1":5}', '{"p1":{"dots":{"game":"chess"}}}', JSON.stringify({ p1: { dots: { ...BOARD, moves: [{ seat: 3, m: 'x' }] } } }), JSON.stringify({ p1: { dots: { ...BOARD, foe: 'nobody' } } }), JSON.stringify({ p1: { dots: { ...BOARD, game: 'ttt' } } })]) {
      kv.set('qk-boards', bad);
      expect(loadBoard(kv, 'p1', 'dots')).toBeNull();
    }
    saveBoard(kv, 'p1', 'dots', BOARD); // and saving over damage works
    expect(loadBoard(kv, 'p1', 'dots')).toEqual(BOARD);
  });

  it('the kid goes first in their first game, then it alternates', () => {
    const kv = memoryKv();
    expect([nextFirst(kv, 'p1', 'ttt'), nextFirst(kv, 'p1', 'ttt'), nextFirst(kv, 'p1', 'ttt')]).toEqual([0, 1, 0]);
    expect(nextFirst(kv, 'p1', 'dots')).toBe(0);
  });
});
