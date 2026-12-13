// The leaderboard: the whole family when linked, otherwise this device's players.
// "All time" ranks lifetime coins; "Today" is the daily race (the day's winner gets a crown).
import { dailyBoard, daysBefore, winnersOf } from '../../game/daily';
import { rankPlayers } from '../../game/leaderboard';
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

export type BoardTab = 'all' | 'today';

const MEDALS = ['🥇', '🥈', '🥉'];

export function boardScreen(nav: BoardNav, tab: BoardTab = 'all', onTab: (t: BoardTab) => void = () => {}): Screen {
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
  const tabs = h(
    'div',
    { class: 'tabs' },
    h('button', { class: `tab${tab === 'all' ? ' on' : ''}`, onclick: () => onTab('all') }, 'All time'),
    h('button', { class: `tab${tab === 'today' ? ' on' : ''}`, onclick: () => onTab('today') }, 'Today'),
  );
  const row = (p: Player, rank: number, sub: string, coins: number) =>
    h(
      'div',
      { class: `board-row${p.id === me ? ' me' : ''}` },
      h('span', { class: 'board-rank' }, rank <= 0 ? '–' : rank <= 3 ? MEDALS[rank - 1] : String(rank)),
      playerFace(p, 40),
      h('span', { class: 'board-who' }, h('span', { class: 'board-name' }, p.name), h('span', { class: 'board-wins' }, sub)),
      h('span', { class: 'board-coins' }, `🪙 ${fmtCoins(coins)}`),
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
        return row(r.player, r.rank, `${r.wins} ${r.wins === 1 ? 'win' : 'wins'}${crowns ? ` · 👑 ${crowns}` : ''}`, r.coins);
      }),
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
    list = h('div', { class: 'board-list' }, ...rows.map((r) => row(r.player, r.coins > 0 ? r.rank : 0, r.coins > 0 ? 'today' : 'no wins yet today', r.coins)));
  }
  const el = h(
    'div',
    { class: 'screen menu board' },
    header(() => nav.showHome(), 'Leaderboard'),
    h('div', { class: 'menu-body' }, tabs, h('div', { class: 'menu-sub' }, note), extra, list),
  );
  return { el };
}
