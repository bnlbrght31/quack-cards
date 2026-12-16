// The open-board games: what they're called, what they pay and the rules they play by.
import { dots } from './dots';
import type { Level, Rules } from './rules';
import { ttt } from './ttt';

export type GameId = 'ttt' | 'dots3' | 'dots5';
/** A game's own page. Both Dots & Boxes sizes share one. */
export type PageId = 'ttt' | 'dots';

export interface GameDef {
  id: GameId;
  page: PageId;
  name: string;
  /** The size's name, when there's a choice. */
  size: string;
  /** Boxes across, for drawing the board (dots only). */
  n: number;
  coins: Record<Level, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rules: Rules<any>;
}

const SMALL_COINS = { easy: 200, medium: 1000, hard: 2000 };

export const GAMES: Record<GameId, GameDef> = {
  ttt: { id: 'ttt', page: 'ttt', name: 'Tic-tac-toe', size: '', n: 3, coins: SMALL_COINS, rules: ttt },
  dots3: { id: 'dots3', page: 'dots', name: 'Dots & Boxes', size: 'Small', n: 3, coins: SMALL_COINS, rules: dots(3) },
  dots5: { id: 'dots5', page: 'dots', name: 'Dots & Boxes', size: 'Big', n: 5, coins: { easy: 500, medium: 2500, hard: 5000 }, rules: dots(5) },
};

export const gameDef = (id: unknown): GameDef | null => (typeof id === 'string' && Object.hasOwn(GAMES, id) ? GAMES[id as GameId] : null);
/** "Dots & Boxes (Big)". */
export const fullName = (g: GameDef): string => (g.size ? `${g.name} (${g.size})` : g.name);
/** What a two-phone win pays: the same as beating the Medium bot. */
export const ROOM_LEVEL: Level = 'medium';

/** Coins for how a game ended: all of it for a win, half for a tie. */
export const payout = (g: GameDef, level: Level, result: 0 | 1 | 'tie'): number => (result === 0 ? g.coins[level] : result === 'tie' ? g.coins[level] / 2 : 0);
