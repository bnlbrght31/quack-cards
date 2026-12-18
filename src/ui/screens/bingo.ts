// QUACK bingo's own page (with the tap-my-own-squares switch), picking how hard, and the room's
// lobby when playing on several phones.
import { BINGO_COINS, SEATS } from '../../bingo/bingo';
import type { Level } from '../../boards/rules';
import type { TableMsg } from '../../engine/table-protocol';
import { fmtCoins } from '../../game/save';
import { h, type Screen } from '../dom';
import { LEVELS, codeCard, coinPill, friendFace, header, page } from './common';
import type { MenuNav } from './menus';

export interface BingoNav extends MenuNav {
  showBingo(): void;
  hasSavedBingo(): boolean;
  resumeBingo(): void;
  showNewBingo(): void;
  startBingo(level: Level): void;
  bingoTap(): boolean;
  setBingoTap(on: boolean): void;
  /** Whether Play together works here (the family link and a server with tables). */
  canPlayTables(): boolean;
  showBingoTogether(): void;
}

/** A little QUACK card for the game's picture. */
export function bingoIcon(): HTMLElement {
  const cells = Array.from({ length: 9 }, (_, i) => {
    const x = 6 + (i % 3) * 13;
    const y = 14 + Math.floor(i / 3) * 11;
    const on = [0, 4, 8].includes(i);
    return `<rect x="${x}" y="${y}" width="11" height="9" rx="2" fill="${on ? '#ffd54a' : '#fff'}" opacity="${on ? 1 : 0.8}"/>`;
  }).join('');
  const svg = `<rect x="3" y="3" width="42" height="44" rx="6" fill="#c2185b"/><text x="24" y="12" text-anchor="middle" font-size="8" font-weight="900" fill="#fff" font-family="system-ui,sans-serif" letter-spacing="1">QUACK</text>${cells}`;
  return h('span', { class: 'game-icon', 'aria-hidden': 'true', html: `<svg viewBox="0 0 48 50">${svg}</svg>` });
}

function tapSwitch(nav: BingoNav): HTMLElement {
  const btn = h('button', { class: 'tap-switch', role: 'switch' });
  const draw = () => {
    const on = nav.bingoTap();
    btn.setAttribute('aria-checked', String(on));
    btn.replaceChildren(h('span', { class: 'tap-knob', 'aria-hidden': 'true' }), h('span', {}, on ? 'I tap my own squares' : 'Squares mark themselves'));
  };
  btn.addEventListener('click', () => (nav.setBingoTap(!nav.bingoTap()), draw()));
  draw();
  return btn;
}

export function bingoScreen(nav: BingoNav): Screen {
  const saved = nav.hasSavedBingo();
  return {
    el: page(
      'home',
      header(() => nav.showHome(), '', coinPill(nav.player())),
      h('div', { class: 'game-top' }, bingoIcon(), h('div', { class: 'game-title' }, 'QUACK Bingo'), h('div', { class: 'menu-sub small' }, 'Five in a row? Shout QUACK!')),
      h(
        'div',
        { class: 'home-buttons' },
        saved ? h('button', { class: 'big-btn', onclick: () => nav.resumeBingo() }, '▶ Keep playing') : null,
        h('button', { class: saved ? 'big-btn alt' : 'big-btn', onclick: () => nav.showNewBingo() }, saved ? 'New game' : '▶ Play'),
        nav.canPlayTables() ? h('button', { class: 'big-btn alt', onclick: () => nav.showBingoTogether() }, '👫 Play together') : null,
        tapSwitch(nav),
      ),
    ),
  };
}

export function newBingoScreen(nav: BingoNav): Screen {
  const body = h(
    'div',
    { class: 'panel' },
    h('div', { class: 'menu-sub dark' }, 'How hard?'),
    h(
      'div',
      { class: 'level-list' },
      ...LEVELS.map((l) =>
        h('button', { class: `level-btn lv-${l.d}`, onclick: () => nav.startBingo(l.d) }, friendFace(l.face, 52), h('span', { class: 'level-name' }, l.label), h('span', { class: 'level-coins' }, `+${fmtCoins(BINGO_COINS[l.d])} 🪙`)),
      ),
    ),
    h('div', { class: 'menu-sub dark small' }, 'Harder friends shout QUACK! faster.'),
  );
  return { el: page('new-game', header(() => nav.showBingo(), 'QUACK Bingo', coinPill(nav.player())), body) };
}

const SPOT = ['bottom', 'left', 'top', 'right'];

/** A bingo room before the first game: the code to read out, who's in, and Start for the maker. */
export function bingoLobbyScreen(o: { msg: TableMsg; connected: boolean; start(): void; leave(): void }): Screen {
  const { msg } = o;
  const people = msg.seats.filter((s) => s && !s.gone).length;
  const maker = msg.seats[0];
  const seatEl = (abs: number) => {
    const spot = `spot-${SPOT[(abs - msg.you + SEATS) % SEATS]}`;
    const s = msg.seats[abs];
    if (!s || s.gone) return h('div', { class: `lobby-seat open ${spot}` }, h('span', { class: 'lobby-q' }, '+'), h('span', { class: 'lobby-name' }, 'Open'), h('small', {}, 'or a duck friend'));
    return h(
      'div',
      { class: `lobby-seat ${spot}${abs === msg.you ? ' me' : ''}` },
      friendFace(s.avatar, 54),
      h('span', { class: 'lobby-name' }, `${abs === msg.you ? 'You' : s.name}${s.connected ? '' : ' 💤'}`),
    );
  };
  const ducks = SEATS - people;
  const action =
    msg.you === 0
      ? h('button', { class: 'big-btn', disabled: people < 2, onclick: () => o.start() }, people < 2 ? 'Waiting for someone to join…' : `Start${ducks ? ` (${ducks} duck friend${ducks > 1 ? 's' : ''})` : ''}`)
      : h('div', { class: 'menu-sub', role: 'status' }, `Waiting for ${maker?.name ?? 'the room maker'} to start…`);
  return {
    el: page(
      'lobby',
      header(() => o.leave(), 'QUACK Bingo'),
      o.connected ? null : h('div', { class: 'lobby-offline', role: 'status' }, 'Reconnecting…'),
      codeCard(msg.code, 'Others tap Play together → Join · QUACK Bingo'),
      h('div', { class: 'lobby-table' }, h('div', { class: 'lobby-felt' }, friendFace('captain', 40, 'happy')), ...[0, 1, 2, 3].map(seatEl)),
      h('div', { class: 'menu-sub small' }, 'Up to 4 phones. Duck friends fill the empty seats.'),
      h('div', { class: 'home-buttons' }, action, h('button', { class: 'big-btn alt', onclick: () => o.leave() }, 'Leave room')),
    ),
  };
}
