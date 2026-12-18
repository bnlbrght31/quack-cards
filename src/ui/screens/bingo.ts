// QUACK bingo's own page (with the tap-my-own-squares switch) and picking how hard.
import { BINGO_COINS } from '../../bingo/bingo';
import type { Level } from '../../boards/rules';
import { fmtCoins } from '../../game/save';
import { h, type Screen } from '../dom';
import { LEVELS, coinPill, friendFace, header, page } from './common';
import type { MenuNav } from './menus';

export interface BingoNav extends MenuNav {
  showBingo(): void;
  hasSavedBingo(): boolean;
  resumeBingo(): void;
  showNewBingo(): void;
  startBingo(level: Level): void;
  bingoTap(): boolean;
  setBingoTap(on: boolean): void;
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
