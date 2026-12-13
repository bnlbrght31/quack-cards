import { describe, expect, it } from 'vitest';
import { dailyBoard, dayCoins, dayKey, daysBefore, settleDays, winnersOf } from './daily';
import { earnedPacks } from './collection';
import { DAILY_PRIZE, addPlayer, award, balance, emptySave, lifetimeCoins, type SaveData } from './save';

const T = '2026-12-13T10:00:00.000Z';
const NOW = '2026-12-14T08:00:00.000Z';

function family(): SaveData {
  let s = { ...emptySave(), deviceId: 'dev-a' };
  s = addPlayer(s, 'Ava', 'cow', T, 'a');
  s = addPlayer(s, 'Ben', 'mono', T, 'b');
  s = addPlayer(s, 'Cy', 'bull', T, 'c');
  return s;
}
const who = (s: SaveData, id: string) => s.players.find((p) => p.id === id)!;

describe('days', () => {
  it('dayKey is the local date', () => {
    expect(dayKey(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03');
    expect(dayKey(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  it('daysBefore steps back across months', () => {
    expect(daysBefore('2026-12-01', 1)).toBe('2026-11-30');
    expect(daysBefore('2026-01-03', 7)).toBe('2025-12-27');
  });

  it('a win counts toward that day on this device', () => {
    let s = award(family(), 'a', 'hard', '2026-12-13');
    s = award(s, 'a', 'easy', '2026-12-13');
    s = award(s, 'a', 'easy', '2026-12-14');
    expect(who(s, 'a').daily).toEqual({ '2026-12-13': { 'dev-a': 11000 }, '2026-12-14': { 'dev-a': 1000 } });
    expect(dayCoins(who(s, 'a'), '2026-12-13')).toBe(11000);
  });

  it('old days are dropped after two weeks', () => {
    let s = award(family(), 'a', 'easy', '2026-11-01');
    s = award(s, 'a', 'easy', '2026-12-13');
    expect(Object.keys(who(s, 'a').daily)).toEqual(['2026-12-13']);
  });
});

describe('settling the daily race', () => {
  it("crowns yesterday's top player, not today's", () => {
    let s = award(family(), 'a', 'medium', '2026-12-13');
    s = award(s, 'b', 'hard', '2026-12-13');
    s = award(s, 'c', 'hard', '2026-12-14');
    s = award(s, 'c', 'hard', '2026-12-14');
    const settled = settleDays(s, '2026-12-14', NOW);
    expect(who(settled, 'b').crowns).toEqual({ '2026-12-13': NOW });
    expect(who(settled, 'a').crowns).toEqual({});
    expect(who(settled, 'c').crowns).toEqual({});
    expect(winnersOf(settled.players, '2026-12-13').map((p) => p.id)).toEqual(['b']);
  });

  it('ties all win', () => {
    let s = award(family(), 'a', 'hard', '2026-12-13');
    s = award(s, 'b', 'hard', '2026-12-13');
    const settled = settleDays(s, '2026-12-14', NOW);
    expect(winnersOf(settled.players, '2026-12-13').map((p) => p.id).sort()).toEqual(['a', 'b']);
  });

  it('a day with no wins has no winner, and settling twice changes nothing', () => {
    const s = settleDays(family(), '2026-12-14', NOW);
    expect(s.players.every((p) => Object.keys(p.crowns).length === 0)).toBe(true);
    const once = settleDays(award(family(), 'a', 'easy', '2026-12-13'), '2026-12-14', NOW);
    expect(settleDays(once, '2026-12-14', '2026-12-15T00:00:00.000Z')).toBe(once);
  });

  it('only looks back a week', () => {
    const s = settleDays(award(family(), 'a', 'easy', '2026-12-01'), '2026-12-14', NOW);
    expect(who(s, 'a').crowns).toEqual({});
  });

  it('the prize is 10,000 coins and a gold pack', () => {
    const s = settleDays(award(family(), 'a', 'easy', '2026-12-13'), '2026-12-14', NOW);
    const a = who(s, 'a');
    expect(DAILY_PRIZE).toBe(10000);
    expect(lifetimeCoins(a)).toBe(1000 + 10000);
    expect(balance(a)).toBe(11000);
    expect(earnedPacks(a)).toEqual(['g:2026-12-13']);
  });
});

describe('daily board', () => {
  it("ranks today's coins, ties share a rank", () => {
    let s = award(family(), 'a', 'hard', '2026-12-14');
    s = award(s, 'b', 'hard', '2026-12-14');
    s = award(s, 'c', 'easy', '2026-12-14');
    s = award(s, 'c', 'hard', '2026-12-13');
    const rows = dailyBoard(s.players, '2026-12-14');
    expect(rows.map((r) => [r.player.name, r.rank, r.coins])).toEqual([
      ['Ava', 1, 10000],
      ['Ben', 1, 10000],
      ['Cy', 3, 1000],
    ]);
  });
});
