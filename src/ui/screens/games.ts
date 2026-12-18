// Choosing a game, each board game's own page, and how a board game ended.
import { GAMES, PAGES, fullName, gameDef, type GameDef, type GameId, type PageId } from '../../boards';
import type { Level } from '../../boards/rules';
import type { FriendId } from '../../engine/cards';
import { CARDS, cardCounts, unopenedPacks } from '../../game/collection';
import { balance, fmtCoins, type Player } from '../../game/save';
import { h, type Screen } from '../dom';
import { LEVELS, codeCard, coinPill, coinsWon, friendFace, header, page, playerFace } from './common';
import { crownNotice, logo, type MenuNav } from './menus';
import { streakBox } from './streak';
import { bingoIcon, type BingoNav } from './bingo';

/** A game's picture: three in a row, a box being closed, or a ship under fire. */
function gameIcon(id: PageId): HTMLElement {
  const svg = {
    ttt: '<path d="M16 4v40M32 4v40M4 16h40M4 32h40" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".75"/><circle cx="10" cy="10" r="5" fill="#ffd54a"/><circle cx="24" cy="24" r="5" fill="#ffd54a"/><circle cx="38" cy="38" r="5" fill="#ffd54a"/><circle cx="38" cy="10" r="5" fill="#7fd3ff"/><circle cx="10" cy="38" r="5" fill="#7fd3ff"/>',
    dots: '<rect x="8" y="8" width="16" height="16" fill="#ffd54a" opacity=".9"/><path d="M8 8h16v16H8zM24 24h16M40 24v16" fill="none" stroke="#ffd54a" stroke-width="3.5" stroke-linecap="round"/><path d="M24 24v16h16" fill="none" stroke="#7fd3ff" stroke-width="3.5" stroke-linecap="round"/><g fill="#fff"><circle cx="8" cy="8" r="3.5"/><circle cx="24" cy="8" r="3.5"/><circle cx="40" cy="8" r="3.5"/><circle cx="8" cy="24" r="3.5"/><circle cx="24" cy="24" r="3.5"/><circle cx="40" cy="24" r="3.5"/><circle cx="8" cy="40" r="3.5"/><circle cx="24" cy="40" r="3.5"/><circle cx="40" cy="40" r="3.5"/></g>',
    ships:
      '<rect x="13" y="12" width="5" height="10" rx="1" fill="#ffb13b"/><rect x="21" y="12" width="5" height="10" rx="1" fill="#ffb13b"/><rect x="29" y="12" width="5" height="10" rx="1" fill="#ffb13b"/><path d="M13 12h5v3h-5zM21 12h5v3h-5zM29 12h5v3h-5z" fill="#222"/><path d="M5 22h38l-5 11H10z" fill="#222"/><path d="M5 22h38l-1 3H6z" fill="#fff"/><path d="M2 38q5-4 11 0t11 0 11 0 11 0" fill="none" stroke="#bfe6ff" stroke-width="3" stroke-linecap="round"/><circle cx="38" cy="10" r="7" fill="none" stroke="#ff5a4e" stroke-width="2.5"/><path d="M38 1v5M38 14v5M29 10h5M42 10h5" stroke="#ff5a4e" stroke-width="2.5" stroke-linecap="round"/>',
  }[id];
  return h('span', { class: 'game-icon', 'aria-hidden': 'true', html: `<svg viewBox="0 0 48 48">${svg}</svg>` });
}

export interface GamesNav extends BingoNav {
  showGame(page: PageId): void;
  /** A board game left half finished. */
  hasSavedBoard(page: PageId): boolean;
  resumeBoard(page: PageId): void;
  showNewBoard(page: PageId): void;
  startBoard(id: GameId, level: Level): void;
  canPlayTables(): boolean;
  showTablesTogether(page: PageId): void;
}

const meButton = (nav: MenuNav, p: Player) => h('button', { class: 'me-btn', 'aria-label': 'Switch player', onclick: () => nav.showProfiles() }, playerFace(p, 36), h('span', {}, p.name));

/** The first screen after choosing who's playing. */
export function pickGameScreen(nav: GamesNav): Screen {
  const p = nav.player();
  const packs = unopenedPacks(p).length;
  const crowns = nav.unseenCrowns();
  const resume = (on: boolean) => (on ? h('span', { class: 'game-resume' }, '▶ Keep playing') : null);
  const streak = nav.streak();
  const board = (id: PageId, name: string) =>
    h('button', { class: `game-tile g-${id}`, onclick: () => nav.showGame(id) }, gameIcon(id), h('span', { class: 'game-name' }, name), resume(nav.hasSavedBoard(id)));
  return {
    el: page(
      'home pick',
      h('div', { class: 'menu-head' }, meButton(nav, p), h('span'), coinPill(p)),
      h('div', { class: 'pick-title' }, 'Pick a game'),
      h(
        'div',
        { class: 'home-buttons' },
        h('button', { class: 'game-tile g-quack', onclick: () => nav.showQuack() }, friendFace('captain', 64, 'happy'), h('span', { class: 'game-name' }, 'Quack!'), resume(!!nav.savedGame()), streak ? h('span', { class: 'game-streak' }, `🎄 ${streak.count} of 10`) : null),
        // A soft hyphen: "Battle-ships" on two lines when a narrow phone needs it.
        h(
          'div',
          { class: 'home-row games' },
          board('ttt', PAGES.ttt.name),
          board('dots', PAGES.dots.name),
          board('ships', 'Battle\u00adships'),
          h('button', { class: 'game-tile g-bingo', onclick: () => nav.showBingo() }, bingoIcon(), h('span', { class: 'game-name' }, 'Bingo'), resume(nav.hasSavedBingo())),
        ),
        packs ? h('button', { class: 'big-btn pack-btn', onclick: () => nav.showPack() }, `📦 Open pack${packs > 1 ? ` (${packs})` : ''}`) : null,
        h(
          'div',
          { class: 'home-row three' },
          h('button', { class: 'tile-btn', onclick: () => nav.showShop() }, h('span', { class: 'tile-icon' }, '🛍️'), 'Shop'),
          h('button', { class: 'tile-btn', onclick: () => nav.showBinder() }, h('span', { class: 'tile-icon' }, '📒'), 'Binder', h('span', { class: 'tile-sub' }, `${cardCounts(p).size}/${CARDS.length}`)),
          h('button', { class: 'tile-btn', onclick: () => nav.showBoard() }, h('span', { class: 'tile-icon' }, '🏆'), 'Leaders'),
        ),
      ),
      crowns.length ? crownNotice(nav, crowns) : null,
    ),
  };
}

function gamePage(nav: GamesNav, top: HTMLElement, o: { saved: boolean; resume(): void; fresh(): void; together: (() => void) | null }): Screen {
  return {
    el: page(
      'home',
      header(() => nav.showHome(), '', coinPill(nav.player())),
      top,
      h(
        'div',
        { class: 'home-buttons' },
        o.saved ? h('button', { class: 'big-btn', onclick: o.resume }, '▶ Keep playing') : null,
        h('button', { class: o.saved ? 'big-btn alt' : 'big-btn', onclick: o.fresh }, o.saved ? 'New game' : '▶ Play'),
        o.together ? h('button', { class: 'big-btn together-btn', onclick: o.together }, '👫 Play together') : null,
      ),
    ),
  };
}

/** The card game's own page. */
export function quackScreen(nav: GamesNav): Screen {
  // After Save or Let it go, show the message a moment, then redraw (the coins changed).
  const box = streakBox(nav, { afterChoice: () => setTimeout(() => box?.isConnected && nav.showQuack(), 1500) });
  return gamePage(nav, h('div', { class: 'game-top' }, logo(), box), { saved: !!nav.savedGame(), resume: () => nav.resumeGame(), fresh: () => nav.showNewGame(), together: nav.canPlayTogether() ? () => nav.showTogether() : null });
}

export function boardGameScreen(nav: GamesNav, id: PageId): Screen {
  const { name, how } = PAGES[id];
  return gamePage(nav, h('div', { class: 'game-top' }, gameIcon(id), h('div', { class: 'game-title' }, name), h('div', { class: 'menu-sub small' }, how)), {
    saved: nav.hasSavedBoard(id),
    resume: () => nav.resumeBoard(id),
    fresh: () => nav.showNewBoard(id),
    together: nav.canPlayTables() ? () => nav.showTablesTogether(id) : null,
  });
}

/** The page's sizes (Small or Big, shown as little boards) or modes (a list), to pick one. */
export function variantButtons(id: PageId, onPick: (g: GameDef) => void): HTMLElement {
  if (id === 'ships')
    return h(
      'div',
      { class: 'mode-list' },
      ...PAGES.ships.games.map((g, i) =>
        h('button', { class: 'mode-btn', onclick: () => onPick(g) }, h('span', { class: 'mode-icon', 'aria-hidden': 'true' }, ['🔥', '💥', '🎯'][i]), h('span', { class: 'level-name' }, g.size), h('span', { class: 'pick-name' }, g.blurb)),
      ),
    );
  return h(
    'div',
    { class: 'size-row' },
    ...PAGES[id].games.map((g) =>
      h(
        'button',
        { class: 'size-btn', onclick: () => onPick(g) },
        h('span', { class: 'size-dots', style: `--n:${g.n + 1}`, 'aria-hidden': 'true' }, ...Array.from({ length: (g.n + 1) ** 2 }, () => h('i'))),
        h('span', { class: 'level-name' }, g.size),
        h('span', { class: 'pick-name' }, g.blurb),
      ),
    ),
  );
}

/** A new game against a bot: the size or mode (if there's a choice), then how hard. */
export function newBoardScreen(nav: GamesNav, id: PageId): Screen {
  const body = h('div', { class: 'panel' });
  const levels = (g: GameDef, back: (() => void) | null) =>
    body.replaceChildren(
      h('div', { class: 'menu-sub dark' }, 'How hard?'),
      h(
        'div',
        { class: 'level-list' },
        ...LEVELS.map((l) =>
          h('button', { class: `level-btn lv-${l.d}`, onclick: () => nav.startBoard(g.id, l.d) }, friendFace(l.face, 52), h('span', { class: 'level-name' }, l.label), h('span', { class: 'level-coins' }, `+${fmtCoins(g.coins[l.d])} 🪙`)),
        ),
      ),
      ...(back ? [h('button', { class: 'text-btn', onclick: back }, '‹ Back')] : []),
    );
  const variants = () => body.replaceChildren(h('div', { class: 'menu-sub dark' }, id === 'ships' ? 'How do you want to fire?' : 'How big?'), variantButtons(id, (g) => levels(g, variants)));
  if (PAGES[id].games.length) variants();
  else levels(GAMES.ttt, null);
  return { el: page('new-game', header(() => nav.showGame(id), PAGES[id].name, coinPill(nav.player())), body) };
}

/** At a two-player table, before anyone has joined. */
export function waitingScreen(o: { code: string | null; game: string | null; connected: boolean; leave(): void }): Screen {
  const g = gameDef(o.game);
  return {
    el: page(
      'lobby',
      header(o.leave, g ? g.name : 'Play together'),
      o.connected ? null : h('div', { class: 'lobby-offline', role: 'status' }, 'Connecting…'),
      o.code ? codeCard(o.code, `Others tap Play together → Join${g ? ` · ${fullName(g)}` : ''}`) : null,
      h('div', { class: 'menu-sub', role: 'status' }, o.code ? 'Waiting for someone to join…' : 'Joining…'),
      o.code ? h('div', { class: 'menu-sub small' }, 'The game starts as soon as they do.') : null,
      h('div', { class: 'home-buttons' }, h('button', { class: 'big-btn alt', onclick: o.leave }, 'Leave room')),
    ),
  };
}

export interface BoardResult extends Screen {
  /** The Play again button, or what we're waiting for instead. */
  setAgain(again: (() => void) | null, note?: string): void;
}

export function boardResultScreen(nav: MenuNav, o: { result: 0 | 1 | 'tie'; score?: [number, number]; foe: { name: string; avatar: FriendId }; coins: number; againFirst: () => void }): BoardResult {
  const me = nav.player();
  const { result, foe } = o;
  const faces =
    result === 'tie'
      ? [friendFace(me.avatar, 76, 'happy'), friendFace(foe.avatar, 76, 'happy')]
      : [friendFace(result === 0 ? me.avatar : foe.avatar, 92, 'happy')];
  const action = h('div', { class: 'result-action', role: 'status' });
  const setAgain: BoardResult['setAgain'] = (again, note) =>
    action.replaceChildren(...(note ? [h('div', { class: 'menu-sub' }, note)] : []), ...(again ? [h('button', { class: 'big-btn', onclick: again }, 'Play again')] : []));
  setAgain(o.againFirst);
  const el = page(
    `result ${result === 1 ? 'lost' : 'won'}`,
    null,
    h('div', { class: 'result-title' }, result === 'tie' ? 'It’s a tie!' : result === 0 ? 'You win!' : 'So close!'),
    h('div', { class: 'result-faces' }, ...faces),
    o.score ? h('div', { class: 'result-clock' }, `You ${o.score[0]} · ${foe.name} ${o.score[1]}`) : null,
    o.coins > 0 ? coinsWon(balance(me), o.coins) : h('div', { class: 'menu-sub' }, result === 1 ? `${foe.name} won this one. Try again!` : ''),
    h('div', { class: 'home-buttons' }, action, h('button', { class: 'big-btn alt', onclick: () => nav.showHome() }, 'Home')),
  );
  return { el, setAgain };
}

/** A table for a game this version doesn't have. */
export function updateNeededScreen(onHome: () => void): Screen {
  return {
    el: page(
      'lobby',
      header(onHome, 'Play together'),
      h('div', { class: 'menu-sub' }, 'Update Quack! to play this one.'),
      h('div', { class: 'menu-sub small' }, 'Close the app all the way, then open it again.'),
      h('div', { class: 'home-buttons' }, h('button', { class: 'big-btn', onclick: onHome }, 'Home')),
    ),
  };
}
