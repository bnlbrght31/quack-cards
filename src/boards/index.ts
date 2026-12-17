// The open-board games: what they're called, what they pay and the rules they play by.
import { dots } from './dots';
import type { Level, Rules } from './rules';
import { ships } from './ships';
import { ttt } from './ttt';

export type GameId = 'ttt' | 'dots3' | 'dots5' | 'shipsStreak' | 'shipsSalvo' | 'shipsOne';
/** A game's own page. Both Dots & Boxes sizes share one, and the three ways to play Battleships. */
export type PageId = 'ttt' | 'dots' | 'ships';

export interface GameDef {
  id: GameId;
  page: PageId;
  name: string;
  /** The size's or mode's name, when there's a choice. */
  size: string;
  /** What the size or mode means, in a few words. */
  blurb: string;
  /** Boxes across, for drawing the board (dots only). */
  n: number;
  coins: Record<Level, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rules: Rules<any>;
}

const SMALL_COINS = { easy: 200, medium: 1000, hard: 2000 };
const BIG_COINS = { easy: 500, medium: 2500, hard: 5000 };
const SHIPS = 'Battleships';

export const GAMES: Record<GameId, GameDef> = {
  ttt: { id: 'ttt', page: 'ttt', name: 'Tic-tac-toe', size: '', blurb: '', n: 3, coins: SMALL_COINS, rules: ttt },
  dots3: { id: 'dots3', page: 'dots', name: 'Dots & Boxes', size: 'Small', blurb: '9 boxes', n: 3, coins: SMALL_COINS, rules: dots(3) },
  dots5: { id: 'dots5', page: 'dots', name: 'Dots & Boxes', size: 'Big', blurb: '25 boxes', n: 5, coins: BIG_COINS, rules: dots(5) },
  shipsStreak: { id: 'shipsStreak', page: 'ships', name: SHIPS, size: 'Hot streak', blurb: 'Keep firing until you miss', n: 10, coins: BIG_COINS, rules: ships('streak') },
  shipsSalvo: { id: 'shipsSalvo', page: 'ships', name: SHIPS, size: 'Salvo', blurb: 'A shot for every ship you have left', n: 10, coins: BIG_COINS, rules: ships('salvo') },
  shipsOne: { id: 'shipsOne', page: 'ships', name: SHIPS, size: 'One shot', blurb: 'One shot a turn', n: 10, coins: BIG_COINS, rules: ships('one') },
};

/** Each page's name, one line on how to play, and its sizes or modes (empty when there's no choice). */
export const PAGES: Record<PageId, { name: string; how: string; games: GameDef[] }> = {
  ttt: { name: GAMES.ttt.name, how: 'Get 3 in a row. Most wins in 5 rounds!', games: [] },
  dots: { name: GAMES.dots3.name, how: 'Draw lines. Close a box and it’s yours!', games: [GAMES.dots3, GAMES.dots5] },
  ships: { name: SHIPS, how: 'Hide your ships. Find theirs. Sink the Titanic!', games: [GAMES.shipsStreak, GAMES.shipsSalvo, GAMES.shipsOne] },
};

export const gameDef = (id: unknown): GameDef | null => (typeof id === 'string' && Object.hasOwn(GAMES, id) ? GAMES[id as GameId] : null);
/** "Dots & Boxes (Big)". */
export const fullName = (g: GameDef): string => (g.size ? `${g.name} (${g.size})` : g.name);
/** What a two-phone win pays: the same as beating the Medium bot. */
export const ROOM_LEVEL: Level = 'medium';

/** Coins for how a game ended: all of it for a win, half for a tie. */
export const payout = (g: GameDef, level: Level, result: 0 | 1 | 'tie'): number => (result === 0 ? g.coins[level] : result === 'tie' ? g.coins[level] / 2 : 0);
