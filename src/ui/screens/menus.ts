// Who's playing, new player, home, new game and the result screen.
import { FRIENDS, FRIEND_NAMES, type FriendId } from '../../engine/cards';
import type { Difficulty } from '../../engine/game';
import { COINS, MAX_NAME_LENGTH, balance, fmtCoins, type Player, type SavedGame } from '../../game/save';
import { h, type Screen } from '../dom';
import { coinPill, friendFace, header, holdButton, page } from './common';

export interface MenuNav {
  players(): Player[];
  player(): Player;
  savedGame(): SavedGame | null;
  canAddPlayer(): boolean;
  choosePlayer(id: string): void;
  addPlayer(name: string, avatar: FriendId): void;
  showProfiles(): void;
  showNewPlayer(): void;
  showHome(): void;
  showNewGame(): void;
  startGame(d: Difficulty, teammate: FriendId): void;
  resumeGame(): void;
  showShop(): void;
  showBoard(): void;
  showGrownups(): void;
}

function logo(): HTMLElement {
  return h('div', { class: 'logo' }, friendFace('captain', 64, 'happy'), h('span', { class: 'logo-text' }, 'Quack!'));
}

export function profilesScreen(nav: MenuNav): Screen {
  const players = nav.players();
  return {
    el: page(
      'profiles',
      null,
      logo(),
      h('div', { class: 'menu-sub' }, players.length ? 'Who’s playing?' : 'Make your player to start!'),
      h(
        'div',
        { class: 'player-grid' },
        ...players.map((p) =>
          h('button', { class: 'player-btn', onclick: () => nav.choosePlayer(p.id) }, friendFace(p.avatar, 72), h('span', { class: 'player-name' }, p.name)),
        ),
        nav.canAddPlayer() ? h('button', { class: 'player-btn add', onclick: () => nav.showNewPlayer() }, h('span', { class: 'plus' }, '+'), h('span', { class: 'player-name' }, 'New player')) : null,
      ),
      h('div', { class: 'grownups-entry' }, holdButton('Grown-ups', () => nav.showGrownups())),
    ),
  };
}

export function newPlayerScreen(nav: MenuNav): Screen {
  let avatar: FriendId = 'captain';
  const input = h('input', { class: 'name-input', maxlength: MAX_NAME_LENGTH, placeholder: 'Your name', autocomplete: 'off', autocapitalize: 'words' }) as HTMLInputElement;
  const go = h('button', { class: 'big-btn', disabled: true }, 'Let’s go!') as HTMLButtonElement;
  input.addEventListener('input', () => (go.disabled = input.value.trim() === ''));
  go.addEventListener('click', () => {
    if (input.value.trim()) nav.addPlayer(input.value, avatar);
  });
  const faces = FRIENDS.map((f) => {
    const b = h('button', { class: `pick-face${f === avatar ? ' on' : ''}`, 'aria-label': FRIEND_NAMES[f] }, friendFace(f, 56));
    b.addEventListener('click', () => {
      avatar = f;
      for (const x of grid.children) x.classList.remove('on');
      b.classList.add('on');
    });
    return b;
  });
  const grid = h('div', { class: 'face-grid' }, ...faces);
  return {
    el: page('new-player', header(() => nav.showProfiles(), 'New player'), h('div', { class: 'panel' }, input, h('div', { class: 'menu-sub dark' }, 'Pick your friend'), grid, go)),
  };
}

export function homeScreen(nav: MenuNav): Screen {
  const p = nav.player();
  const saved = nav.savedGame();
  return {
    el: page(
      'home',
      h(
        'div',
        { class: 'menu-head' },
        h('button', { class: 'me-btn', 'aria-label': 'Switch player', onclick: () => nav.showProfiles() }, friendFace(p.avatar, 36), h('span', {}, p.name)),
        h('span'),
        coinPill(p),
      ),
      logo(),
      h(
        'div',
        { class: 'home-buttons' },
        saved ? h('button', { class: 'big-btn', onclick: () => nav.resumeGame() }, '▶ Keep playing') : null,
        h('button', { class: saved ? 'big-btn alt' : 'big-btn', onclick: () => nav.showNewGame() }, saved ? 'New game' : '▶ Play'),
        h(
          'div',
          { class: 'home-row' },
          h('button', { class: 'tile-btn', onclick: () => nav.showShop() }, h('span', { class: 'tile-icon' }, '🛍️'), 'Shop'),
          h('button', { class: 'tile-btn', onclick: () => nav.showBoard() }, h('span', { class: 'tile-icon' }, '🏆'), 'Leaderboard'),
        ),
      ),
    ),
  };
}

const LEVELS: { d: Difficulty; label: string; face: FriendId }[] = [
  { d: 'easy', label: 'Easy', face: 'cow' },
  { d: 'medium', label: 'Medium', face: 'mono' },
  { d: 'hard', label: 'Hard', face: 'bull' },
];

export function newGameScreen(nav: MenuNav): Screen {
  const me = nav.player();
  let chosen: Difficulty | null = null;
  const body = h('div', { class: 'panel' });
  const showLevels = () => {
    body.replaceChildren(
      h('div', { class: 'menu-sub dark' }, 'How hard?'),
      h(
        'div',
        { class: 'level-list' },
        ...LEVELS.map((l) =>
          h(
            'button',
            { class: `level-btn lv-${l.d}`, onclick: () => ((chosen = l.d), showTeammates()) },
            friendFace(l.face, 52),
            h('span', { class: 'level-name' }, l.label),
            h('span', { class: 'level-coins' }, `+${fmtCoins(COINS[l.d])} 🪙`),
          ),
        ),
      ),
    );
  };
  const showTeammates = () => {
    body.replaceChildren(
      h('div', { class: 'menu-sub dark' }, 'Pick your teammate'),
      h(
        'div',
        { class: 'face-grid big' },
        ...FRIENDS.map((f) =>
          h('button', { class: 'pick-face', onclick: () => chosen && nav.startGame(chosen, f) }, friendFace(f, 64), h('span', { class: 'pick-name' }, FRIEND_NAMES[f])),
        ),
      ),
      h('button', { class: 'text-btn', onclick: showLevels }, '‹ Back'),
    );
  };
  showLevels();
  return { el: page('new-game', header(() => nav.showHome(), 'New game', coinPill(me)), body) };
}

export function resultScreen(nav: MenuNav, g: SavedGame, won: boolean, coins: number, again: () => void): Screen {
  const me = nav.player();
  const faces = won
    ? h('div', { class: 'result-faces' }, friendFace(me.avatar, 84, 'happy'), friendFace(g.teammate, 84, 'happy'))
    : h('div', { class: 'result-faces' }, friendFace(g.opponents[0], 72, 'happy'), friendFace(g.opponents[1], 72, 'happy'));
  const count = h('span', {}, fmtCoins(balance(me) - coins));
  const el = page(
    `result ${won ? 'won' : 'lost'}`,
    null,
    h('div', { class: 'result-title' }, won ? 'Your team wins!' : 'So close!'),
    faces,
    won
      ? h('div', { class: 'result-coins' }, h('div', { class: 'earned' }, `+${fmtCoins(coins)} 🪙`), h('div', { class: 'coin-pill' }, '🪙 ', count))
      : h('div', { class: 'menu-sub' }, `${FRIEND_NAMES[g.opponents[0]]} and ${FRIEND_NAMES[g.opponents[1]]} won this one. Try again!`),
    h('div', { class: 'home-buttons' }, h('button', { class: 'big-btn', onclick: again }, 'Play again'), h('button', { class: 'big-btn alt', onclick: () => nav.showHome() }, 'Home')),
  );
  if (won) {
    // Count the coins up into the total.
    const start = balance(me) - coins;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0 - 400) / 900);
      count.textContent = fmtCoins(start + Math.max(0, Math.round(coins * k)));
      if (k < 1 && el.isConnected !== false) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  return { el };
}
