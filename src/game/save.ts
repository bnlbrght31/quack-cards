// Everything saved on the device: players, their coins and unlocks, and each player's game in
// progress. Pure functions over plain data.
//
// Coins are never stored as a balance. A player's lifetime coins are the sum of what each device
// earned (one counter per device, so syncing two devices just takes the larger of each), and the
// balance is lifetime minus the price of everything owned. Buying the same thing on two devices
// therefore costs once, and no coins can be lost in a merge.
import { FRIENDS, type FriendId } from '../engine/cards';
import { GAME_CLOCK_MS, type Difficulty, type GameState } from '../engine/game';
import list from './card-list.json';
import { dayKey, keepRecent } from './days';
import { addResult, emptyResults, parseResults, type Played, type Results } from './results';
import { FREE_BACK, FREE_TABLE, priceOf, shopItem } from './shop';

export const SAVE_VERSION = 1;
export const MAX_PLAYERS = 5;
export const MAX_NAME_LENGTH = 12;

export const COINS: Record<Difficulty, number> = { easy: 1000, medium: 5000, hard: 10000 };

/** Coins for winning a day's race (daily.ts), on top of a gold pack. */
export const DAILY_PRIZE = 10000;

/** A coin amount the way kids read it: 10,000. */
export const fmtCoins = (n: number): string => n.toLocaleString('en-US');

export interface Player {
  id: string;
  name: string;
  avatar: FriendId;
  /** When the name or avatar last changed (newest wins when devices sync). */
  editedAt: string;
  /** Lifetime coins earned, by device id. */
  earned: Record<string, number>;
  /** Wins, by device id. */
  wins: Record<string, number>;
  /** Item id → when it was first bought. */
  owned: Record<string, string>;
  equipped: { back: string; table: string; at: string };
  /** Coins won from games each day ('YYYY-MM-DD' on the winning device), by device id. */
  daily: Record<string, Record<string, number>>;
  /** Days this player won the daily race → when the crown was given. */
  crowns: Record<string, string>;
  /** Opened card packs, by pack id (collection.ts). */
  packs: Record<string, OpenedPack>;
  /** Every finished game, for the wins leaderboard (results.ts). */
  results: Results;
}

export interface OpenedPack {
  at: string;
  cards: string[];
}

export interface SavedGame {
  state: GameState;
  difficulty: Difficulty;
  teammate: FriendId;
  opponents: [FriendId, FriendId];
  /** Time left on the game clock in ms (missing = a fresh 3:00). */
  clockMs?: number;
}

export interface SaveData {
  version: typeof SAVE_VERSION;
  /** This device's id (kept in its own storage key; never synced). */
  deviceId: string;
  players: Player[];
  /** Player id → when they were removed, so another device can't bring them back. */
  deleted: Record<string, string>;
  /** Each player's game in progress (this device only). */
  games: Record<string, SavedGame>;
}

export function emptySave(): SaveData {
  return { version: SAVE_VERSION, deviceId: '', players: [], deleted: {}, games: {} };
}

const sum = (r: Record<string, number>): number => Object.values(r).reduce((a, b) => a + b, 0);

export const lifetimeCoins = (p: Player): number => sum(p.earned) + DAILY_PRIZE * Object.keys(p.crowns).length;
export const totalWins = (p: Player): number => sum(p.wins);
export const spent = (p: Player): number => Object.keys(p.owned).reduce((a, id) => a + priceOf(id), 0);
export const balance = (p: Player): number => Math.max(0, lifetimeCoins(p) - spent(p));

const deviceKey = (save: SaveData): string => save.deviceId || 'local';

export function updatePlayer(save: SaveData, id: string, change: (p: Player) => Player): SaveData {
  return { ...save, players: save.players.map((p) => (p.id === id ? change(p) : p)) };
}

export function newPlayer(id: string, name: string, avatar: FriendId, now: string): Player {
  return {
    id,
    name: name.trim().slice(0, MAX_NAME_LENGTH),
    avatar,
    editedAt: now,
    earned: {},
    wins: {},
    owned: { [FREE_BACK]: now, [FREE_TABLE]: now },
    equipped: { back: FREE_BACK, table: FREE_TABLE, at: now },
    daily: {},
    crowns: {},
    packs: {},
    results: emptyResults(),
  };
}

export function addPlayer(save: SaveData, name: string, avatar: FriendId, now: string, id: string = randomPlayerId()): SaveData {
  if (save.players.some((p) => p.id === id)) return save;
  return { ...save, players: [...save.players, newPlayer(id, name, avatar, now)] };
}

export function editPlayer(save: SaveData, id: string, name: string, avatar: FriendId, now: string): SaveData {
  return updatePlayer(save, id, (p) => ({ ...p, name: name.trim().slice(0, MAX_NAME_LENGTH), avatar, editedAt: now }));
}

export function removePlayer(save: SaveData, id: string, now: string): SaveData {
  const games = { ...save.games };
  delete games[id];
  return { ...save, players: save.players.filter((p) => p.id !== id), deleted: { ...save.deleted, [id]: now }, games };
}

/** Coins won, counted on this device (and toward `day`'s race). Not a win: no pack progress. */
export function awardCoins(save: SaveData, id: string, coins: number, day: string = dayKey(new Date())): SaveData {
  const dev = deviceKey(save);
  return updatePlayer(save, id, (p) => {
    const today = p.daily[day] ?? {};
    return {
      ...p,
      earned: { ...p.earned, [dev]: (p.earned[dev] ?? 0) + coins },
      daily: keepRecent({ ...p.daily, [day]: { ...today, [dev]: (today[dev] ?? 0) + coins } }, day),
    };
  });
}

/** A card game win: the difficulty's coins and one win (wins earn packs). */
export function award(save: SaveData, id: string, d: Difficulty, day: string = dayKey(new Date())): SaveData {
  const dev = deviceKey(save);
  return updatePlayer(awardCoins(save, id, COINS[d], day), id, (p) => ({ ...p, wins: { ...p.wins, [dev]: (p.wins[dev] ?? 0) + 1 } }));
}

/** A finished game (won, lost or tied), for the wins leaderboard. Coins are paid separately. */
export function recordResult(save: SaveData, id: string, played: Played, day: string = dayKey(new Date())): SaveData {
  return updatePlayer(save, id, (p) => ({ ...p, results: addResult(p.results, deviceKey(save), day, played) }));
}

/** Buy an item, or null when it's unknown, already owned or too expensive. */
export function buy(save: SaveData, id: string, itemId: string, now: string): SaveData | null {
  const p = save.players.find((x) => x.id === id);
  const item = shopItem(itemId);
  if (!p || !item || p.owned[itemId] || balance(p) < item.price) return null;
  return updatePlayer(save, id, (x) => ({ ...x, owned: { ...x.owned, [itemId]: now } }));
}

/** Use an owned card back or table (anything else leaves the save unchanged). */
export function equip(save: SaveData, id: string, itemId: string, now: string): SaveData {
  const p = save.players.find((x) => x.id === id);
  const item = shopItem(itemId);
  if (!p || !item || !p.owned[itemId]) return save;
  return updatePlayer(save, id, (x) => ({ ...x, equipped: { ...x.equipped, [item.kind]: itemId, at: now } }));
}

export function setGame(save: SaveData, id: string, game: SavedGame | null): SaveData {
  const games = { ...save.games };
  if (game) games[id] = game;
  else delete games[id];
  return { ...save, games };
}

function randomPlayerId(): string {
  try {
    if (crypto.randomUUID) return `q-${crypto.randomUUID()}`;
  } catch {
    // fall through
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---- reading saved data back (never trust it: old versions, other devices, hand edits) ----

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isFriend = (x: unknown): x is FriendId => typeof x === 'string' && (FRIENDS as readonly string[]).includes(x);

function numbers(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (isObj(x)) for (const [k, v] of Object.entries(x)) if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.floor(v);
  return out;
}

const CARD_IDS = new Set(list.map((c) => c.id));

function packs(x: unknown): Record<string, OpenedPack> {
  const out: Record<string, OpenedPack> = {};
  if (!isObj(x)) return out;
  for (const [id, v] of Object.entries(x)) {
    if (!isObj(v) || typeof v.at !== 'string' || !Array.isArray(v.cards)) continue;
    out[id] = { at: v.at, cards: v.cards.filter((c): c is string => typeof c === 'string' && CARD_IDS.has(c)) };
  }
  return out;
}

function byDay(x: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  if (isObj(x)) for (const [day, v] of Object.entries(x)) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && isObj(v)) out[day] = numbers(v);
  return out;
}

function strings(x: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (isObj(x)) for (const [k, v] of Object.entries(x)) if (typeof v === 'string') out[k] = v;
  return out;
}

export function parsePlayer(x: unknown): Player | null {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string' || !isFriend(x.avatar)) return null;
  const at = typeof x.editedAt === 'string' ? x.editedAt : new Date(0).toISOString();
  const owned = strings(x.owned);
  owned[FREE_BACK] ??= at;
  owned[FREE_TABLE] ??= at;
  const eq = isObj(x.equipped) ? x.equipped : {};
  return {
    id: x.id,
    name: x.name.slice(0, MAX_NAME_LENGTH),
    avatar: x.avatar,
    editedAt: at,
    earned: numbers(x.earned),
    wins: numbers(x.wins),
    owned,
    equipped: {
      back: typeof eq.back === 'string' && owned[eq.back] ? eq.back : FREE_BACK,
      table: typeof eq.table === 'string' && owned[eq.table] ? eq.table : FREE_TABLE,
      at: typeof eq.at === 'string' ? eq.at : at,
    },
    daily: byDay(x.daily),
    crowns: Object.fromEntries(Object.entries(strings(x.crowns)).filter(([day]) => /^\d{4}-\d{2}-\d{2}$/.test(day))),
    packs: packs(x.packs),
    results: parseResults(x.results),
  };
}

export function parseSave(text: string | null): SaveData {
  const save = emptySave();
  if (!text) return save;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return save;
  }
  if (!isObj(raw)) return save;
  if (typeof raw.deviceId === 'string') save.deviceId = raw.deviceId;
  if (Array.isArray(raw.players)) save.players = raw.players.map(parsePlayer).filter((p): p is Player => p !== null);
  save.deleted = strings(raw.deleted);
  if (isObj(raw.games)) {
    for (const [id, g] of Object.entries(raw.games)) {
      const game = checkGame(g);
      if (game) save.games[id] = game;
    }
  }
  return save;
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save);
}

function checkGame(x: unknown): SavedGame | null {
  if (!isObj(x) || !isObj(x.state)) return null;
  const s = x.state;
  const ok =
    Array.isArray(s.hands) && s.hands.length === 4 && Array.isArray(s.deck) && Array.isArray(s.discard) && s.discard.length > 0 &&
    typeof s.turn === 'number' && typeof s.color === 'string' && Array.isArray(s.quacked);
  if (!ok) return null;
  if (!['easy', 'medium', 'hard'].includes(x.difficulty as string) || !isFriend(x.teammate)) return null;
  if (!Array.isArray(x.opponents) || x.opponents.length !== 2 || !x.opponents.every(isFriend)) return null;
  const g = { ...x } as unknown as SavedGame;
  if (!(typeof g.clockMs === 'number' && g.clockMs >= 0 && g.clockMs <= GAME_CLOCK_MS)) delete g.clockMs;
  return g;
}

export function serializeGame(g: SavedGame): string {
  return JSON.stringify(g);
}

export function parseGame(text: string): SavedGame | null {
  try {
    return checkGame(JSON.parse(text));
  } catch {
    return null;
  }
}
