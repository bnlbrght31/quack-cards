// QUACK bingo on several phones: a table on the sync server with 4 seats, which only relays moves.
//
// Every phone deals the same game from the table id and game number. One phone, the caller, posts
// the calls and shouts for the duck friends in the empty seats; anyone posts their own QUACK!.
// Every phone plays the move list the same way, so they all agree on who won.
//   m = k (1–75): call number k. Counts only when it's the next call.
//   m = CLAIM:    QUACK! for that move's seat. Counts only with a line among the calls so far.
import type { Level } from '../boards/rules';
import { FRIENDS, type FriendId } from '../engine/cards';
import { createRng, shuffleInPlace } from '../engine/rng';
import { CALL_MS, FRIEND_DELAY, READY_MS, SEATS, hasLine, type Deal } from './bingo';

export const CLAIM = 900;
const TOTAL = 75;

export const roomGameId = (level: Level): string => `bingo-${level}`;

/** The duck friends' level a room's game id carries, or null when it isn't a bingo room. */
export function roomLevel(game: unknown): Level | null {
  const m = typeof game === 'string' ? /^bingo-(easy|medium|hard)$/.exec(game) : null;
  return m ? (m[1] as Level) : null;
}

/** The seed every phone at the table deals from. */
export function roomSeed(id: string, gameNo: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${id}:${gameNo}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

export interface SeatLike {
  name: string;
  avatar: FriendId;
  connected: boolean;
  gone: boolean;
}

const fourSeats = <T>(seats: (T | null)[]): (T | null)[] => Array.from({ length: SEATS }, (_, i) => seats[i] ?? null);

/** The duck friend in each empty seat (null where a person sits), never one of the people's pictures. */
export function roomFriends(seed: number, seats: (SeatLike | null)[]): (FriendId | null)[] {
  const all = fourSeats(seats);
  const taken = new Set(all.flatMap((s) => (s ? [s.avatar] : [])));
  const pool = shuffleInPlace(createRng(seed ^ 0x5bd1e995), FRIENDS.filter((f) => !taken.has(f)));
  let k = 0;
  return all.map((s) => (s ? null : (pool[k++ % pool.length] ?? FRIENDS[0])));
}

export interface RoomState {
  /** How many numbers have been called. */
  calls: number;
  winner: number | null;
}

export function replayRoom(d: Deal, moves: readonly { seat: number; m: number }[]): RoomState {
  let calls = 0;
  for (const { seat, m } of moves) {
    if (m === calls + 1 && calls < TOTAL) calls++;
    else if (m === CLAIM && Number.isInteger(seat) && seat >= 0 && seat < SEATS) {
      const called = new Set(d.calls.slice(0, calls));
      const card = d.cards[seat];
      if (hasLine(card, (i) => called.has(card[i]))) return { calls, winner: seat };
    }
  }
  return { calls, winner: null };
}

/** The seat whose phone calls the numbers: the first one that's on the table (-1 when none is). */
export const callerSeat = (seats: readonly (SeatLike | null)[]): number => seats.findIndex((s) => !!s && s.connected && !s.gone);

/** The caller's clock: when the next number is due, and when each duck friend shouts. */
export class Caller {
  private calls = -1;
  private since = 0;
  private lines = new Map<number, number>();

  constructor(
    private d: Deal,
    private level: Level,
    /** Seats the duck friends sit in. */
    private friends: number[],
  ) {}

  /** The move to post now, if any: a friend's QUACK! (for their seat) or the next call (no seat: mine). */
  next(state: RoomState, now: number): { m: number; seat?: number } | null {
    if (state.winner !== null) return null;
    if (state.calls !== this.calls) {
      this.calls = state.calls;
      this.since = now;
    }
    const called = new Set(this.d.calls.slice(0, state.calls));
    for (const seat of this.friends) {
      const card = this.d.cards[seat];
      if (!hasLine(card, (i) => called.has(card[i]))) continue;
      if (!this.lines.has(seat)) this.lines.set(seat, now);
      if (now - (this.lines.get(seat) as number) >= FRIEND_DELAY[this.level]) return { m: CLAIM, seat };
    }
    if (state.calls >= TOTAL) return null;
    return now - this.since >= (state.calls === 0 ? READY_MS : CALL_MS) ? { m: state.calls + 1 } : null;
  }
}
