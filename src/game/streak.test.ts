import { describe, expect, it } from 'vitest';
import { mergeSaves } from './merge';
import { addPlayer, awardCoins, balance, emptySave, parseSave, serializeSave, type SaveData } from './save';
import { priceOf } from './shop';
import type { KeyValue } from './store';
import { challengeOn, hasTree, letGo, loadStreak, countStreak, savePrice, saveStreak, STREAK_GOAL, XMAS_BADGE } from './streak';

const DAY = '2026-12-20';
const NOW = '2026-12-20T12:00:00.000Z';

function memory(): KeyValue {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

function kid(coins = 0): SaveData {
  const s = addPlayer({ ...emptySave(), deviceId: 'dev-a' }, 'Sam', 'cow', NOW, 'p1');
  return coins ? awardCoins(s, 'p1', coins, DAY) : s;
}

const me = (s: SaveData) => s.players[0];

function play(s: SaveData, kv: KeyValue, results: boolean[], day = DAY): SaveData {
  return results.reduce((acc, won) => countStreak(acc, kv, 'p1', won, day), s);
}

describe('the Christmas streak', () => {
  it('ten wins in a row earn the tree', () => {
    const kv = memory();
    let s = play(kid(), kv, Array(9).fill(true));
    expect(loadStreak(kv, 'p1').count).toBe(9);
    expect(hasTree(me(s))).toBe(false);
    s = play(s, kv, [true]);
    expect(hasTree(me(s))).toBe(true);
    expect(me(s).owned[XMAS_BADGE]).toBeTruthy();
    expect(STREAK_GOAL).toBe(10);
  });

  it('a loss waits for a choice; letting it go starts over', () => {
    const kv = memory();
    play(kid(), kv, [true, true, true, false]);
    expect(loadStreak(kv, 'p1')).toEqual({ count: 3, saves: 0, pending: true });
    letGo(kv, 'p1');
    expect(loadStreak(kv, 'p1')).toEqual({ count: 0, saves: 0, pending: false });
  });

  it('saving costs 5,000, then 10,000, then 20,000 in the same run', () => {
    const kv = memory();
    let s = play(kid(50000), kv, [true, false]);
    expect(savePrice(loadStreak(kv, 'p1'))).toBe(5000);
    s = saveStreak(s, kv, 'p1', NOW) as SaveData;
    expect(balance(me(s))).toBe(45000);
    expect(loadStreak(kv, 'p1')).toEqual({ count: 1, saves: 1, pending: false });
    s = play(s, kv, [false]);
    expect(savePrice(loadStreak(kv, 'p1'))).toBe(10000);
    s = saveStreak(s, kv, 'p1', '2026-12-20T12:05:00.000Z') as SaveData;
    expect(balance(me(s))).toBe(35000);
    s = play(s, kv, [false]);
    expect(savePrice(loadStreak(kv, 'p1'))).toBe(20000);
  });

  it('a new run starts back at 5,000', () => {
    const kv = memory();
    let s = play(kid(50000), kv, [true, false]);
    s = saveStreak(s, kv, 'p1', NOW) as SaveData;
    s = play(s, kv, [false]);
    letGo(kv, 'p1');
    play(s, kv, [true, false]);
    expect(savePrice(loadStreak(kv, 'p1'))).toBe(5000);
  });

  it("can't save without enough coins, or without a loss to save", () => {
    const kv = memory();
    const s = play(kid(4999), kv, [true]);
    expect(saveStreak(s, kv, 'p1', NOW)).toBeNull(); // no loss yet
    const lost = play(s, kv, [false]);
    expect(saveStreak(lost, kv, 'p1', NOW)).toBeNull();
    expect(loadStreak(kv, 'p1').pending).toBe(true);
  });

  it('a loss left open counts as letting go when the next game ends', () => {
    const kv = memory();
    play(kid(), kv, [true, true, false, true]);
    expect(loadStreak(kv, 'p1')).toEqual({ count: 1, saves: 0, pending: false });
  });

  it('a loss with no wins yet has nothing to save', () => {
    const kv = memory();
    play(kid(), kv, [false]);
    expect(loadStreak(kv, 'p1')).toEqual({ count: 0, saves: 0, pending: false });
  });

  it('runs through January 1, then nothing changes', () => {
    expect(challengeOn('2026-12-17')).toBe(true);
    expect(challengeOn('2027-01-01')).toBe(true);
    expect(challengeOn('2027-01-02')).toBe(false);
    const kv = memory();
    play(kid(), kv, [true, true], '2027-01-02');
    expect(loadStreak(kv, 'p1').count).toBe(0);
  });

  it('stops counting once the tree is earned', () => {
    const kv = memory();
    const s = play(kid(), kv, [...Array(10).fill(true), false]);
    expect(loadStreak(kv, 'p1').pending).toBe(false);
    expect(hasTree(me(s))).toBe(true);
  });

  it('saves are paid on every device after a sync, and two saves both count', () => {
    const kvA = memory();
    const kvB = memory();
    const base = kid(50000);
    const a = saveStreak(play(base, kvA, [true, false]), kvA, 'p1', NOW) as SaveData;
    const b = saveStreak(play({ ...base, deviceId: 'dev-b' }, kvB, [true, false]), kvB, 'p1', '2026-12-20T13:00:00.000Z') as SaveData;
    const merged = parseSave(serializeSave(mergeSaves(a, b)));
    expect(balance(me(merged))).toBe(40000);
  });

  it('reads the price from a save id; the badge is free', () => {
    expect(priceOf('xmas-save:2026-12-20T12:00:00.000Z:20000')).toBe(20000);
    expect(priceOf('xmas-save:junk')).toBe(0);
    expect(priceOf(XMAS_BADGE)).toBe(0);
  });

  it('shrugs off junk in storage', () => {
    const kv = memory();
    kv.set('qk-xmas', '{"p1":{"count":"lots","saves":-2}}');
    expect(loadStreak(kv, 'p1')).toEqual({ count: 0, saves: 0, pending: false });
    kv.set('qk-xmas', 'not json');
    expect(loadStreak(kv, 'p1')).toEqual({ count: 0, saves: 0, pending: false });
  });
});
