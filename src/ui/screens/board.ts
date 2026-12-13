// The leaderboard: the whole family when linked, otherwise this device's players.
import { rankPlayers } from '../../game/leaderboard';
import { fmtCoins, type Player } from '../../game/save';
import type { SyncState } from '../../sync/quack-sync';
import { h, type Screen } from '../dom';
import { friendFace, header, page } from './common';

export interface BoardNav {
  players(): Player[];
  currentId(): string | null;
  linked(): boolean;
  syncState(): SyncState;
  showHome(): void;
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function boardScreen(nav: BoardNav): Screen {
  const rows = rankPlayers(nav.players());
  const me = nav.currentId();
  const state = nav.syncState();
  const note = !nav.linked()
    ? 'Just this phone. A grown-up can link the family in Grown-ups.'
    : state.kind === 'waiting'
      ? 'Family board turns on once the sync server is updated.'
      : state.kind === 'offline'
        ? 'Offline: showing the last family board.'
        : 'Everyone in the family';
  return {
    el: page(
      'board',
      header(() => nav.showHome(), 'Leaderboard'),
      h('div', { class: 'menu-sub' }, note),
      rows.length === 0
        ? h('div', { class: 'panel' }, 'No players yet.')
        : h(
            'div',
            { class: 'board-list' },
            ...rows.map((r) =>
              h(
                'div',
                { class: `board-row${r.player.id === me ? ' me' : ''}` },
                h('span', { class: 'board-rank' }, r.rank <= 3 ? MEDALS[r.rank - 1] : String(r.rank)),
                friendFace(r.player.avatar, 40),
                h(
                  'span',
                  { class: 'board-who' },
                  h('span', { class: 'board-name' }, r.player.name),
                  h('span', { class: 'board-wins' }, `${r.wins} ${r.wins === 1 ? 'win' : 'wins'}`),
                ),
                h('span', { class: 'board-coins' }, `🪙 ${fmtCoins(r.coins)}`),
              ),
            ),
          ),
    ),
  };
}
