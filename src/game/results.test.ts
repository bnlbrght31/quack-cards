import { describe, expect, it } from 'vitest';
import { mergePlayer } from './merge';
import { addPlayer, emptySave, parseSave, recordResult, serializeSave } from './save';
import { ANY, addResult, bucketKey, emptyResults, mergeResults, opponentsIn, parseResults, person, rankWins, readBucket, tally, type Played, type Results } from './results';

const TODAY = '2026-12-17';
const win = (over: Partial<Played> = {}): Played => ({ game: 'ttt', level: 'easy', against: ['bigDino'], won: true, ...over });
const loss = (over: Partial<Played> = {}): Played => win({ ...over, won: false });
const add = (r: Results, plays: [string, Played][], dev = 'd1') => plays.reduce((x, [day, p]) => addResult(x, dev, day, p), r);

describe('results', () => {
  it('counts played and won, for all time and by day', () => {
    const r = add(emptyResults(), [[TODAY, win()], [TODAY, loss()], ['2026-12-01', win()]]);
    expect(tally(r, ANY, TODAY)).toEqual({ played: 3, won: 2 });
    expect(tally(r, { ...ANY, period: 'week' }, TODAY)).toEqual({ played: 2, won: 1 });
    expect(tally(r, { ...ANY, period: 'month' }, TODAY)).toEqual({ played: 3, won: 2 });
  });

  it('a week is today and the 6 days before; a month is 30 days', () => {
    const r = add(emptyResults(), [['2026-12-11', win()], ['2026-12-10', win()], ['2026-11-18', win()], ['2026-11-17', win()]]);
    expect(tally(r, { ...ANY, period: 'week' }, TODAY).won).toBe(1);
    expect(tally(r, { ...ANY, period: 'month' }, TODAY).won).toBe(3);
    expect(tally(r, ANY, TODAY).won).toBe(4);
  });

  it('keeps only the last month of days, but all time keeps everything', () => {
    const r = add(emptyResults(), [['2026-01-01', win()], [TODAY, win()]]);
    expect(Object.keys(r.days)).toEqual([TODAY]);
    expect(tally(r, ANY, TODAY).won).toBe(2);
  });

  it('filters by game, level and opponent (a card game has two)', () => {
    const r = add(emptyResults(), [
      [TODAY, win({ game: 'quack', level: 'hard', against: ['cow', 'mono'] })],
      [TODAY, win({ game: 'ships', level: 'people', against: [person('Sam')] })],
      [TODAY, loss({ game: 'ships', level: 'medium', against: ['cow'] })],
    ]);
    expect(tally(r, { ...ANY, game: 'ships' }, TODAY)).toEqual({ played: 2, won: 1 });
    expect(tally(r, { ...ANY, level: 'hard' }, TODAY)).toEqual({ played: 1, won: 1 });
    expect(tally(r, { ...ANY, against: 'cow' }, TODAY)).toEqual({ played: 2, won: 1 });
    expect(tally(r, { ...ANY, against: '@Sam', game: 'ships' }, TODAY)).toEqual({ played: 1, won: 1 });
    expect(tally(r, { ...ANY, against: 'mono', game: 'ships' }, TODAY)).toEqual({ played: 0, won: 0 });
    expect(opponentsIn([r]).sort()).toEqual(['@Sam', 'cow', 'mono']);
  });

  it('bucket keys read back, and names cannot break them', () => {
    expect(readBucket(bucketKey({ game: 'quack', level: 'easy', against: ['mono', 'cow', 'cow'] }))).toEqual({ game: 'quack', level: 'easy', against: ['cow', 'mono'] });
    expect(person(' A|B,C ')).toBe('@A B C');
    expect(readBucket('chess|easy|cow')).toBeNull();
    expect(readBucket('ttt|easy')).toBeNull();
  });

  it('merging takes the larger count from each device, so nothing doubles or goes missing', () => {
    const base = add(emptyResults(), [[TODAY, win()]]);
    const a = add(base, [[TODAY, win()]], 'd1'); // d1: 2 played
    const b = add(base, [[TODAY, loss()]], 'd2'); // d1: 1, d2: 1
    const m = mergeResults(a, b);
    expect(tally(m, ANY, TODAY)).toEqual({ played: 3, won: 2 });
    expect(mergeResults(m, m)).toEqual(m);
    expect(tally(mergeResults(b, a), { ...ANY, period: 'week' }, TODAY)).toEqual({ played: 3, won: 2 });
  });

  it('reads junk safely', () => {
    expect(parseResults(null)).toEqual(emptyResults());
    const r = parseResults({ all: { 'ttt|easy|cow': { d1: [3, 9], d2: 'x', d3: [-1, 0] }, 'nope|x|y': { d1: [1, 1] } }, days: { bad: {}, [TODAY]: { 'ttt|easy|cow': { d1: [1, 0] } } } });
    expect(r.all).toEqual({ 'ttt|easy|cow': { d1: [3, 3] } });
    expect(Object.keys(r.days)).toEqual([TODAY]);
  });

  it('ranks by wins, then win rate; players with no games go last, unranked', () => {
    const p = (name: string, plays: Played[]) => ({ name, results: add(emptyResults(), plays.map((x) => [TODAY, x])) });
    const rows = rankWins([p('Ann', [win(), loss()]), p('Bo', []), p('Cy', [win()]), p('Di', [win(), win()])], ANY, TODAY);
    expect(rows.map((r) => [r.player.name, r.rank])).toEqual([['Di', 1], ['Cy', 2], ['Ann', 3], ['Bo', 0]]);
    const tied = rankWins([p('Ann', [win()]), p('Bo', [win()])], ANY, TODAY);
    expect(tied.map((r) => r.rank)).toEqual([1, 1]);
  });

  it('is saved, loaded and merged with the player', () => {
    let save = addPlayer({ ...emptySave(), deviceId: 'd1' }, 'Ann', 'cow', TODAY, 'p1');
    save = recordResult(save, 'p1', win(), TODAY);
    const back = parseSave(serializeSave(save));
    expect(tally(back.players[0].results, ANY, TODAY)).toEqual({ played: 1, won: 1 });
    const other = recordResult({ ...back, deviceId: 'd2' }, 'p1', loss(), TODAY);
    expect(tally(mergePlayer(save.players[0], other.players[0]).results, ANY, TODAY)).toEqual({ played: 2, won: 1 });
  });
});
