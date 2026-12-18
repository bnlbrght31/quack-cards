// The leaderboard: the whole family when linked, otherwise this device's players.
// "Coins" ranks lifetime coins; "Wins" ranks games won, filtered by game, opponent, bot level and
// period; "Today" is the daily race (the day's winner gets a crown).
import { PAGES } from '../../boards';
import { FRIENDS, FRIEND_NAMES, type FriendId } from '../../engine/cards';
import { dailyBoard, daysBefore, winnersOf } from '../../game/daily';
import { rankPlayers } from '../../game/leaderboard';
import { opponentsIn, rankWins, RESULT_GAMES, RESULT_LEVELS, type Opponent, type Period, type ResultFilter, type ResultGame, type ResultLevel } from '../../game/results';
import { DAILY_PRIZE, fmtCoins, type Player } from '../../game/save';
import type { SyncState } from '../../sync/quack-sync';
import { h, type Screen } from '../dom';
import { header, playerFace } from './common';

export interface BoardNav {
  players(): Player[];
  currentId(): string | null;
  linked(): boolean;
  syncState(): SyncState;
  /** Today's date on this device, 'YYYY-MM-DD'. */
  today(): string;
  showHome(): void;
}

export type BoardTab = 'all' | 'wins' | 'today';
export interface BoardView {
  tab: BoardTab;
  /** The Wins tab's filters. */
  filter: ResultFilter;
}

const MEDALS = ['🥇', '🥈', '🥉'];

const GAME_NAMES: Record<ResultGame, string> = { quack: 'Quack!', ttt: PAGES.ttt.name, dots: PAGES.dots.name, ships: PAGES.ships.name, bingo: 'Bingo' };
const LEVEL_NAMES: Record<ResultLevel, string> = { easy: 'Easy bots', medium: 'Medium bots', hard: 'Hard bots', people: 'Two phones' };
const PERIOD_NAMES: Record<Period, string> = { all: 'All time', month: 'Last month', week: 'Last week' };

const opponentName = (o: Opponent): string => (o.startsWith('@') ? o.slice(1) : (FRIEND_NAMES[o as FriendId] ?? o));

/** A drop-down filter. `''` is "any". */
function choice<T extends string>(label: string, value: T | null, options: [T, string][], any: string | null, onPick: (v: T | null) => void): HTMLElement {
  const sel = h(
    'select',
    { class: 'filter-select', 'aria-label': label },
    ...(any === null ? [] : [h('option', { value: '' }, any)]),
    ...options.map(([v, name]) => h('option', { value: v }, name)),
  ) as HTMLSelectElement;
  sel.value = value ?? '';
  sel.addEventListener('change', () => onPick((sel.value || null) as T | null));
  return sel;
}

export function boardScreen(nav: BoardNav, view: BoardView = { tab: 'all', filter: { period: 'all', game: null, level: null, against: null } }, onView: (v: BoardView) => void = () => {}): Screen {
  const { tab, filter } = view;
  const players = nav.players();
  const me = nav.currentId();
  const state = nav.syncState();
  const note = !nav.linked()
    ? 'Just this phone. A grown-up can link the family in Grown-ups.'
    : state.kind === 'waiting'
      ? 'Family board turns on once the sync server is updated.'
      : state.kind === 'offline'
        ? 'Offline: showing the last family board.'
        : 'Everyone in the family';
  const tabBtn = (t: BoardTab, label: string) => h('button', { class: `tab${tab === t ? ' on' : ''}`, onclick: () => onView({ ...view, tab: t }) }, label);
  const tabs = h('div', { class: 'tabs' }, tabBtn('all', 'Coins'), tabBtn('wins', 'Wins'), tabBtn('today', 'Today'));
  const row = (p: Player, rank: number, sub: string, right: string) =>
    h(
      'div',
      { class: `board-row${p.id === me ? ' me' : ''}` },
      h('span', { class: 'board-rank' }, rank <= 0 ? '–' : rank <= 3 ? MEDALS[rank - 1] : String(rank)),
      playerFace(p, 40),
      h('span', { class: 'board-who' }, h('span', { class: 'board-name' }, p.name), h('span', { class: 'board-wins' }, sub)),
      h('span', { class: 'board-coins' }, right),
    );

  let list: HTMLElement;
  let extra: HTMLElement | null = null;
  if (players.length === 0) list = h('div', { class: 'panel' }, 'No players yet.');
  else if (tab === 'all') {
    list = h(
      'div',
      { class: 'board-list' },
      ...rankPlayers(players).map((r) => {
        const crowns = Object.keys(r.player.crowns).length;
        return row(r.player, r.rank, `${r.wins} Quack! ${r.wins === 1 ? 'win' : 'wins'}${crowns ? ` · 👑 ${crowns}` : ''}`, `🪙 ${fmtCoins(r.coins)}`);
      }),
    );
  } else if (tab === 'wins') {
    const set = (change: Partial<ResultFilter>) => onView({ ...view, filter: { ...filter, ...change } });
    // Friends first in their usual order, then people by name.
    const seen = opponentsIn(players.map((p) => p.results));
    const bots = FRIENDS.filter((f) => seen.includes(f));
    const people = seen.filter((o) => o.startsWith('@')).sort();
    if (filter.against && !seen.includes(filter.against)) people.push(filter.against);
    extra = h(
      'div',
      { class: 'filters' },
      choice<Period>('Time', filter.period, (['all', 'month', 'week'] as Period[]).map((p) => [p, PERIOD_NAMES[p]]), null, (v) => set({ period: v ?? 'all' })),
      choice<ResultGame>('Game', filter.game, RESULT_GAMES.map((g) => [g, GAME_NAMES[g]]), 'All games', (v) => set({ game: v })),
      choice<Opponent>('Against', filter.against, [...bots, ...people].map((o) => [o, opponentName(o)]), 'Anyone', (v) => set({ against: v })),
      choice<ResultLevel>('How hard', filter.level, RESULT_LEVELS.map((l) => [l, LEVEL_NAMES[l]]), 'Any level', (v) => set({ level: v })),
    );
    const rows = rankWins(players, filter, nav.today());
    const none = rows.every((r) => r.played === 0);
    list = h(
      'div',
      { class: 'board-list' },
      ...(none ? [h('div', { class: 'race-note' }, 'No games like that yet. Go play some!')] : []),
      ...rows.map((r) =>
        row(r.player, r.rank, r.played ? `${r.played} played · ${Math.round((100 * r.won) / r.played)}% won` : 'no games yet', `🏅 ${fmtCoins(r.won)}`),
      ),
    );
  } else {
    const today = nav.today();
    const rows = dailyBoard(players, today);
    const champs = winnersOf(players, daysBefore(today, 1));
    extra = h(
      'div',
      { class: 'race-note' },
      h('div', {}, `Most coins today wins 👑 +${fmtCoins(DAILY_PRIZE)} 🪙 and a gold pack!`),
      champs.length ? h('div', { class: 'race-champ' }, `Yesterday: 👑 ${champs.map((p) => p.name).join(' & ')}`) : null,
    );
    list = h('div', { class: 'board-list' }, ...rows.map((r) => row(r.player, r.coins > 0 ? r.rank : 0, r.coins > 0 ? 'today' : 'no wins yet today', `🪙 ${fmtCoins(r.coins)}`)));
  }
  const el = h(
    'div',
    { class: 'screen menu board' },
    header(() => nav.showHome(), 'Leaderboard'),
    h('div', { class: 'menu-body' }, tabs, h('div', { class: 'menu-sub' }, note), extra, list),
  );
  return { el };
}
