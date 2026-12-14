// What phones and a Play together room say to each other over the WebSocket. The room (on the sync
// server) runs the game with this same engine; phones only send taps and draw what they're sent.
//
// The sync server keeps a generated copy of this folder: after changing anything here, run
// `npm run copy-quack` in Plushie Blast's worker/ (its tests fail until the copies match).
import type { FriendId } from './cards';
import type { Action, Difficulty, GameEvent, GameState } from './game';

/** An action without its seat: the room knows who sent it. */
export type SeatlessAction =
  | { type: 'play'; cardId: number; color?: GameState['color'] }
  | { type: 'draw' }
  | { type: 'keep' }
  | { type: 'take' }
  | { type: 'challenge' }
  | { type: 'quack' };

export type ClientMsg =
  | { t: 'hello'; token?: string; name: string; avatar: FriendId; playerId: string; make?: { level: Difficulty } }
  | { t: 'sit'; seat: number }
  | { t: 'start' }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'act'; action: SeatlessAction };

/** A seat in the room: a person (maybe away), a bot, or (in the lobby) nobody yet. */
export type SeatView = { name: string; avatar: FriendId; bot: boolean; connected: boolean } | null;

/** The game as one seat may see it, turned so that seat is 0 (you), 2 your teammate. */
export interface GameMsg {
  view: GameState;
  /** What just happened, for the animations (same seat numbering as `view`). */
  events: GameEvent[];
  /** Time left on the game clock, in ms. */
  clockLeft: number;
  /** Time left for your move, in ms (null when it isn't your move). */
  turnLeft: number | null;
}

export type Phase = 'lobby' | 'playing' | 'done';

export interface RoomMsg {
  t: 'room';
  /** This room's id (changes when a room code is reused). */
  id: string;
  code: string;
  /** Your seat, 0–3, in the room's own numbering (seats[] below). */
  you: number;
  /** Your seat token: send it back in hello to get your seat again. */
  token: string;
  maker: number;
  level: Difficulty;
  phase: Phase;
  seats: SeatView[];
  /** Counts games played in this room (Play again starts the next one). */
  gameNo: number;
  game?: GameMsg;
  /** Set when phase is 'done'. team 0 = your team. points = [your team, theirs]. */
  result?: { team: 0 | 1; points: [number, number]; byClock: boolean };
}

export interface GoneMsg {
  t: 'gone';
  why: 'not-found' | 'full' | 'closed' | 'started';
}

export type ServerMsg = RoomMsg | GoneMsg;

/** Engine actions a phone may send (catch and the clock ones are the room's alone). */
export const SEATLESS_TYPES = ['play', 'draw', 'keep', 'take', 'challenge', 'quack'] as const;

export function withSeat(a: SeatlessAction, seat: number): Action {
  return { ...a, seat } as Action;
}

/** Words for room codes: short, easy to say on the phone, nothing that looks like another. */
export const ROOM_WORDS = [
  'duck', 'cow', 'dino', 'boat', 'moon', 'star', 'frog', 'bear', 'fish', 'cake', 'kite', 'lamp',
  'sock', 'tree', 'bell', 'drum', 'goat', 'hat', 'pig', 'owl', 'bus', 'cup', 'jam', 'sun',
  'wave', 'shell', 'crab', 'whale', 'seal', 'snail', 'apple', 'grape', 'lemon', 'pear', 'plum', 'robot',
] as const;

export const ROOM_CODE_PATTERN = /^[a-z]{3,6}\d{2}$/;

/** A typed room code as the server knows it ("Duck 42" → "duck42"), or null if it can't be one. */
export function normalizeRoomCode(input: string): string | null {
  const code = input.toLowerCase().replace(/[^a-z0-9]/g, '');
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

/** "duck42" → "DUCK 42". */
export function showRoomCode(code: string): string {
  const m = /^([a-z]+)(\d+)$/.exec(code);
  return m ? `${m[1].toUpperCase()} ${m[2]}` : code.toUpperCase();
}
