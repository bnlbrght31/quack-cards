// Who's playing, new player, home, new game and the result screen.
import { FRIENDS, FRIEND_NAMES, type FriendId } from '../../engine/cards';
import { teamPoints, type Difficulty } from '../../engine/game';
import { CARDS, cardCounts, unopenedPacks } from '../../game/collection';
import { COINS, DAILY_PRIZE, MAX_NAME_LENGTH, balance, fmtCoins, type Player, type SavedGame } from '../../game/save';
import { h, type Screen } from '../dom';
import { coinPill, friendFace, header, holdButton, page, playerFace } from './common';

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
  showBinder(): void;
  /** Open a pack: this one if given and waiting, else the next. */
  showPack(packId?: string): void;
  /** Days the current player won that this device hasn't celebrated yet. */
  unseenCrowns(): string[];
  markCrownsSeen(): void;
  /** Linked to the family, and the sync server has Play together rooms. */
  canPlayTogether(): boolean;
  showTogether(): void;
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
          h('button', { class: 'player-btn', onclick: () => nav.choosePlayer(p.id) }, playerFace(p, 72), h('span', { class: 'player-name' }, p.name)),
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

function crownNotice(nav: MenuNav, days: string[]): HTMLElement {
  const n = days.length;
  const box = h(
    'div',
    { class: 'overlay' },
    h(
      'div',
      { class: 'picker crown-box' },
      h('div', { class: 'crown' }, '👑'),
      h('div', { class: 'picker-title' }, n === 1 ? `You won ${dayName(days[0])}’s race!` : `You won ${n} daily races!`),
      h('p', {}, `+${fmtCoins(DAILY_PRIZE * n)} 🪙 and ${n === 1 ? 'a gold pack' : `${n} gold packs`}`),
      h('button', { class: 'big-btn', onclick: () => (nav.markCrownsSeen(), nav.showPack(`g:${days[0]}`)) }, n === 1 ? 'Open it!' : 'Open them!'),
      h('button', { class: 'text-btn', onclick: () => (nav.markCrownsSeen(), box.remove()) }, 'Later'),
    ),
  );
  return box;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function dayName(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return date.toDateString() === yesterday.toDateString() ? 'yesterday' : DAY_NAMES[date.getDay()];
}

export function homeScreen(nav: MenuNav): Screen {
  const p = nav.player();
  const saved = nav.savedGame();
  const packs = unopenedPacks(p).length;
  const found = cardCounts(p).size;
  const crowns = nav.unseenCrowns();
  return {
    el: page(
      'home',
      h(
        'div',
        { class: 'menu-head' },
        h('button', { class: 'me-btn', 'aria-label': 'Switch player', onclick: () => nav.showProfiles() }, playerFace(p, 36), h('span', {}, p.name)),
        h('span'),
        coinPill(p),
      ),
      logo(),
      h(
        'div',
        { class: 'home-buttons' },
        saved ? h('button', { class: 'big-btn', onclick: () => nav.resumeGame() }, '▶ Keep playing') : null,
        h('button', { class: saved ? 'big-btn alt' : 'big-btn', onclick: () => nav.showNewGame() }, saved ? 'New game' : '▶ Play'),
        nav.canPlayTogether() ? h('button', { class: 'big-btn together-btn', onclick: () => nav.showTogether() }, '👫 Play together') : null,
        packs ? h('button', { class: 'big-btn pack-btn', onclick: () => nav.showPack() }, `📦 Open pack${packs > 1 ? ` (${packs})` : ''}`) : null,
        h(
          'div',
          { class: 'home-row three' },
          h('button', { class: 'tile-btn', onclick: () => nav.showShop() }, h('span', { class: 'tile-icon' }, '🛍️'), 'Shop'),
          h('button', { class: 'tile-btn', onclick: () => nav.showBinder() }, h('span', { class: 'tile-icon' }, '📒'), 'Binder', h('span', { class: 'tile-sub' }, `${found}/${CARDS.length}`)),
          h('button', { class: 'tile-btn', onclick: () => nav.showBoard() }, h('span', { class: 'tile-icon' }, '🏆'), 'Leaders'),
        ),
      ),
      crowns.length ? crownNotice(nav, crowns) : null,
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

export interface ResultOptions {
  /** The other team's names (Play together: real people as well as friends). */
  names?: [string, string];
  againLabel?: string;
  /** Points when the clock ended it ([yours, theirs]), null when someone went out. */
  clock?: [number, number] | null;
}

export function resultScreen(nav: MenuNav, g: SavedGame, won: boolean, coins: number, again: () => void, newPack = false, opts: ResultOptions = {}): Screen {
  const me = nav.player();
  const faces = won
    ? h('div', { class: 'result-faces' }, friendFace(me.avatar, 84, 'happy'), friendFace(g.teammate, 84, 'happy'))
    : h('div', { class: 'result-faces' }, friendFace(g.opponents[0], 72, 'happy'), friendFace(g.opponents[1], 72, 'happy'));
  const count = h('span', {}, fmtCoins(balance(me) - coins));
  // Nobody went out: the game clock ended it, on points.
  const onClock = opts.clock !== undefined ? opts.clock !== null : g.state.hands.every((hand) => hand.length > 0);
  const [ours, theirs] = opts.clock ?? teamPoints(g.state);
  const [them1, them2] = opts.names ?? [FRIEND_NAMES[g.opponents[0]], FRIEND_NAMES[g.opponents[1]]];
  const el = page(
    `result ${won ? 'won' : 'lost'}`,
    null,
    h('div', { class: 'result-title' }, won ? 'Your team wins!' : 'So close!'),
    faces,
    onClock ? h('div', { class: 'result-clock' }, `⏱️ Time’s up! Your team ${ours} points · ${them1} & ${them2} ${theirs}${ours === theirs ? '. Tied, so fewer cards won.' : ''}`) : null,
    won
      ? h('div', { class: 'result-coins' }, h('div', { class: 'earned' }, `+${fmtCoins(coins)} 🪙`), h('div', { class: 'coin-pill' }, '🪙 ', count))
      : h('div', { class: 'menu-sub' }, `${them1} and ${them2} won this one. Try again!`),
    newPack ? h('button', { class: 'big-btn pack-btn new-pack', onclick: () => nav.showPack() }, '📦 New pack! Open it') : null,
    h('div', { class: 'home-buttons' }, h('button', { class: newPack ? 'big-btn alt' : 'big-btn', onclick: again }, opts.againLabel ?? 'Play again'), h('button', { class: 'big-btn alt', onclick: () => nav.showHome() }, 'Home')),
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
