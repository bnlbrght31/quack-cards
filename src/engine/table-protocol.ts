// What phones and a two-player table say to each other (Tic-tac-toe, Dots & Boxes). The table on
// the sync server only keeps the seats and the list of moves; the phones know the rules.
//
// The sync server keeps a generated copy of this folder: after changing anything here, run
// `npm run copy-quack` in Plushie Blast's worker/ (its tests fail until the copies match).
import type { FriendId } from './cards';
import type { GoneMsg } from './room-protocol';

/** One move: the seat it's for and a number only the game understands. */
export interface TableMove {
  seat: 0 | 1;
  m: number;
}

export type TableClientMsg =
  | { t: 'hello'; token?: string; name: string; avatar: FriendId; playerId: string; make?: { game: string } }
  /** Move number `n` (from 0) of game `gameNo`. `seat` may be the other one while they're away. */
  | { t: 'move'; gameNo: number; n: number; seat: 0 | 1; m: number }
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
  /** Your seat. The seat that goes first is (gameNo - 1) % 2. */
  you: 0 | 1;
  token: string;
  game: string;
  phase: 'lobby' | 'playing';
  gameNo: number;
  seats: [TableSeatView, TableSeatView | null];
  moves: TableMove[];
  /** Who has tapped Play again. */
  ready: [boolean, boolean];
}

export type TableServerMsg = TableMsg | GoneMsg;
