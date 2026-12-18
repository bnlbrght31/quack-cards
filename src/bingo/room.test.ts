import { describe, expect, it } from 'vitest';
import { CALL_MS, FRIEND_DELAY, READY_MS, deal, lineAt } from './bingo';
import { CLAIM, Caller, callerSeat, replayRoom, roomFriends, roomGameId, roomLevel, roomSeed } from './room';

const person = (avatar: 'cow' | 'mono' | 'bull' | 'captain', connected = true, gone = false) => ({ name: avatar, avatar, connected, gone });

describe('room game ids', () => {
  it('carry the duck friends’ level', () => {
    expect(roomGameId('hard')).toBe('bingo-hard');
    expect(['easy', 'medium', 'hard'].map((l) => roomLevel(`bingo-${l}`))).toEqual(['easy', 'medium', 'hard']);
    for (const g of ['bingo', 'bingo-x', 'ttt', null, 7]) expect(roomLevel(g)).toBeNull();
  });
});

describe('the deal every phone shares', () => {
  it('comes from the table id and game number', () => {
    expect(roomSeed('ab12cd34ef', 1)).toBe(roomSeed('ab12cd34ef', 1));
    expect(roomSeed('ab12cd34ef', 2)).not.toBe(roomSeed('ab12cd34ef', 1));
    expect(roomSeed('ab12cd34eg', 1)).not.toBe(roomSeed('ab12cd34ef', 1));
    expect(Number.isInteger(roomSeed('x', 1)) && roomSeed('x', 1) >= 0).toBe(true);
  });

  it('puts a different duck friend in each empty seat, never one of the people', () => {
    const seats = [person('cow'), null, person('mono'), null];
    const f = roomFriends(42, seats);
    expect(f[0]).toBeNull();
    expect(f[2]).toBeNull();
    expect(f[1]).not.toBe(f[3]);
    for (const x of [f[1], f[3]]) expect(['captain', 'bigDino', 'ninaDino', 'bull']).toContain(x);
    expect(roomFriends(42, seats)).toEqual(f);
    expect(roomFriends(7, [person('cow'), person('mono')])).toHaveLength(4);
  });
});

describe('playing the move list', () => {
  const d = deal(99);
  const callsUpTo = (k: number) => Array.from({ length: k }, (_, i) => ({ seat: 0, m: i + 1 }));

  it('counts a call only when it is the next one', () => {
    expect(replayRoom(d, [{ seat: 0, m: 1 }, { seat: 1, m: 1 }, { seat: 0, m: 3 }, { seat: 1, m: 2 }])).toEqual({ calls: 2, winner: null });
  });

  it('the first QUACK! with a real line wins, and nothing after it counts', () => {
    const at = lineAt(d.cards[2], d.calls);
    const early = [...callsUpTo(at - 1), { seat: 2, m: CLAIM }];
    expect(replayRoom(d, early)).toEqual({ calls: at - 1, winner: null });
    const won = [...early, { seat: 0, m: at }, { seat: 2, m: CLAIM }, { seat: 1, m: CLAIM }, { seat: 0, m: at + 1 }];
    expect(replayRoom(d, won)).toEqual({ calls: at, winner: 2 });
  });

  it('ignores claims for seats that don’t exist', () => {
    expect(replayRoom(d, [...callsUpTo(75), { seat: 4, m: CLAIM }, { seat: -1, m: CLAIM }]).winner).toBeNull();
  });
});

describe('the caller', () => {
  it('is the first seat whose phone is on the table', () => {
    expect(callerSeat([person('cow', false), null, person('mono', true, true), person('bull')])).toBe(3);
    expect(callerSeat([person('cow', false), null])).toBe(-1);
  });

  it('calls after getting ready, then every few seconds, until someone wins', () => {
    const d = deal(5);
    const c = new Caller(d, 'easy', []);
    expect(c.next({ calls: 0, winner: null }, 1000)).toBeNull();
    expect(c.next({ calls: 0, winner: null }, 1000 + READY_MS)).toEqual({ m: 1 });
    expect(c.next({ calls: 1, winner: null }, 5000)).toBeNull();
    expect(c.next({ calls: 1, winner: null }, 5000 + CALL_MS)).toEqual({ m: 2 });
    expect(c.next({ calls: 1, winner: 2 }, 99_000)).toBeNull();
    expect(new Caller(d, 'easy', []).next({ calls: 75, winner: null }, 0)).toBeNull();
  });

  it('shouts for a duck friend once their line has waited the level’s delay', () => {
    // A deal where seat 3 gets a line before seat 1 does.
    const seed = Array.from({ length: 200 }, (_, i) => i).find((i) => {
      const x = deal(i);
      return lineAt(x.cards[3], x.calls) < lineAt(x.cards[1], x.calls);
    }) as number;
    const d = deal(seed);
    const at = lineAt(d.cards[3], d.calls);
    const c = new Caller(d, 'medium', [1, 3]);
    expect(c.next({ calls: at - 1, winner: null }, 0)).toBeNull();
    const state = { calls: at, winner: null };
    expect(c.next(state, 10_000)).toBeNull();
    expect(c.next(state, 10_000 + FRIEND_DELAY.medium - 1)).toBeNull();
    expect(c.next(state, 10_000 + FRIEND_DELAY.medium)).toEqual({ m: CLAIM, seat: 3 });
  });
});
