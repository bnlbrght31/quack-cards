import { describe, expect, it } from 'vitest';
import { DEAL_MS, GAME_CLOCK_MS, newGame } from '../engine/game';
import { dealLength, dealOrder, roomIsDealing } from './deal';

describe('the deal at the start of a game', () => {
  it('goes around the table one card at a time, from the first player', () => {
    expect(dealOrder([2, 2, 2, 2], 1)).toEqual([1, 2, 3, 0, 1, 2, 3, 0]);
  });

  it('deals every card in every hand of a new game', () => {
    const counts = newGame(5).hands.map((x) => x.length);
    const order = dealOrder(counts, 0);
    expect([0, 1, 2, 3].map((s) => order.filter((x) => x === s).length)).toEqual(counts);
  });

  it('is over before a room starts its clocks', () => {
    expect(dealLength(28)).toBeLessThanOrEqual(DEAL_MS - 200);
  });

  it('plays in a room only while the room is waiting for it', () => {
    expect(roomIsDealing(GAME_CLOCK_MS + DEAL_MS)).toBe(true);
    expect(roomIsDealing(GAME_CLOCK_MS + DEAL_MS - 50)).toBe(true);
    expect(roomIsDealing(GAME_CLOCK_MS + 500)).toBe(false); // came back near the end of the deal
    expect(roomIsDealing(GAME_CLOCK_MS)).toBe(false); // a server that doesn't wait
    expect(roomIsDealing(60_000)).toBe(false);
  });
});
