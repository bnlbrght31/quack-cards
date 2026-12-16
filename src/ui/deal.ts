// The shuffle and deal that open a game: the order the cards go out in, and how long each part
// takes. The table (table.ts) draws it.
import { DEAL_MS, GAME_CLOCK_MS } from '../engine/game';

/** The deck splits and riffles together this many times. */
export const RIFFLES = 2;
export const RIFFLE_MS = 400;
/** Time between one dealt card and the next, and how long each one flies. */
export const DEAL_GAP_MS = 50;
export const DEAL_FLY_MS = 220;
/** Turning over the first card of the pile. */
export const FLIP_MS = 300;

/** The whole opening, for `cards` dealt cards. */
export const dealLength = (cards: number): number => RIFFLES * RIFFLE_MS + Math.max(0, cards - 1) * DEAL_GAP_MS + DEAL_FLY_MS + FLIP_MS;

/** Which seat gets each card: one at a time around the table, starting with whoever plays first. */
export function dealOrder(counts: number[], first: number): number[] {
  const order: number[] = [];
  for (let round = 0; round < Math.max(...counts); round++) {
    for (let i = 0; i < counts.length; i++) {
      const seat = (first + i) % counts.length;
      if (round < counts[seat]) order.push(seat);
    }
  }
  return order;
}

/**
 * Whether a Play together game is just being dealt. The room adds DEAL_MS to a new game's clock, so
 * more than a full clock means it is waiting for us; someone coming back later skips the show.
 */
export const roomIsDealing = (clockLeft: number): boolean => clockLeft > GAME_CLOCK_MS + DEAL_MS / 2;
