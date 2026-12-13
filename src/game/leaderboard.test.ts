import { describe, expect, it } from 'vitest';
import { rankPlayers } from './leaderboard';
import { newPlayer, type Player } from './save';

const T = '2026-12-13T10:00:00.000Z';
const p = (id: string, name: string, coins: number, wins: number, spentOn: string[] = []): Player => ({
  ...newPlayer(id, name, 'cow', T),
  earned: { d: coins },
  wins: { d: wins },
  owned: { 'back-captain': T, 'table-felt': T, ...Object.fromEntries(spentOn.map((s) => [s, T])) },
});

describe('rankPlayers', () => {
  it('ranks by lifetime coins, then wins, then name', () => {
    const rows = rankPlayers([p('a', 'Zoe', 40, 2), p('b', 'Amy', 60, 3), p('c', 'Bo', 40, 4), p('d', 'Al', 40, 4)]);
    expect(rows.map((r) => r.player.name)).toEqual(['Amy', 'Al', 'Bo', 'Zoe']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 2, 4]);
  });

  it('spending never lowers rank', () => {
    const rows = rankPlayers([p('a', 'Saver', 50, 3), p('b', 'Spender', 60, 3, ['table-beach'])]);
    expect(rows[0].player.name).toBe('Spender');
    expect(rows[0].coins).toBe(60);
  });
});
