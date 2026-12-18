// What phones and a table say to each other (two seats for Tic-tac-toe, Dots & Boxes, Battleships;
// up to four for QUACK Bingo). The table on the sync server only keeps the seats and the list of
// moves; the phones know the rules.
//
// The sync server keeps a generated copy of this folder: after changing anything here, run
// `npm run copy-quack` in Plushie Blast's worker/ (its tests fail until the copies match).
import type { FriendId } from './cards';
import type { GoneMsg } from './room-protocol';

/** One move: the seat it's for and a number only the game understands. */
export interface TableMove {
  seat: number;
  m: number;
}

export type TableClientMsg =
  /** `make.seats`: 2–4 (default 2). A full table starts by itself. */
  | { t: 'hello'; token?: string; name: string; avatar: FriendId; playerId: string; make?: { game: string; seats?: number } }
  /** Move number `n` (from 0) of game `gameNo`. `seat` may be another one while nobody's phone is in it. */
  | { t: 'move'; gameNo: number; n: number; seat: number; m: number }
  /** The maker starts a table that isn't full (at least 2 people in it). */
  | { t: 'start' }
  | { t: 'again'; gameNo: number }
  | { t: 'leave' };

export interface TableSeatView {
  name: string;
  avatar: FriendId;
  /** Their phone is on the table. */
  connected: boolean;
  /** They left for good: a bot finishes the game. */
  gone: boolean;
}

export interface TableMsg {
  t: 'table';
  /** This table's id (changes when a code is reused). */
  id: string;
  code: string;
  /** Your seat. In a two-seat game the seat that goes first is (gameNo - 1) % 2. */
  you: number;
  token: string;
  game: string;
  phase: 'lobby' | 'playing';
  gameNo: number;
  /** One per seat; seat 0 is the maker's, null is empty. */
  seats: (TableSeatView | null)[];
  moves: TableMove[];
  /** Who has tapped Play again. */
  ready: boolean[];
}

export type TableServerMsg = TableMsg | GoneMsg;
