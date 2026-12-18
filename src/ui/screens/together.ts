// Play together: join one of the family's open rooms (any game), or make one for this game. The card
// game and bingo ask for the bots' level; Dots & Boxes asks for the size, Battleships for how to fire.
import { BINGO_COINS } from '../../bingo/bingo';
import { roomLevel } from '../../bingo/room';
import { GAMES, PAGES, fullName, gameDef, payout, ROOM_LEVEL, type GameDef, type PageId } from '../../boards';
import type { Level } from '../../boards/rules';
import type { Difficulty } from '../../engine/game';
import { normalizeRoomCode, showRoomCode } from '../../engine/room-protocol';
import { COINS, fmtCoins } from '../../game/save';
import type { RoomEntry } from '../../sync/rooms-api';
import { h, type Screen } from '../dom';
import { LEVELS, friendFace, header, page } from './common';
import { variantButtons } from './games';

export interface TogetherNav {
  back(): void;
  /** Which game a new room is for. */
  game: 'quack' | 'bingo' | PageId;
  /** Make a card game room, a two-player table or a bingo table; resolves with a message for the kid if it couldn't. */
  make(what: { level: Difficulty } | { game: GameDef } | { bingo: Level }): Promise<string | null>;
  join(room: RoomEntry): void;
  joinCode(code: string): void;
  /** Every open room in the family, for any game. */
  list(): Promise<RoomEntry[] | null>;
}

const LIST_EVERY_MS = 5000;

const roomGame = (r: RoomEntry): string => {
  if (!r.game) return 'Quack!';
  if (roomLevel(r.game)) return 'QUACK Bingo';
  const g = gameDef(r.game);
  return g ? fullName(g) : 'A newer game';
};

export function togetherScreen(nav: TogetherNav): Screen {
  const note = h('div', { class: 'together-note', role: 'status' });
  const makePanel = h('div', { class: 'make-panel' });
  const make = async (what: Parameters<TogetherNav['make']>[0]) => {
    const btns = [...makePanel.querySelectorAll('button')];
    btns.forEach((x) => (x.disabled = true));
    note.textContent = 'Making a room…';
    const err = await nav.make(what);
    if (err) {
      note.textContent = err;
      btns.forEach((x) => (x.disabled = false));
    }
  };
  const pays = (g: GameDef) => `+${fmtCoins(payout(g, ROOM_LEVEL, 0))} 🪙`;
  if (nav.game === 'quack') {
    makePanel.append(
      h('div', { class: 'menu-sub dark small' }, 'Pick how hard the bots are'),
      h(
        'div',
        { class: 'level-list' },
        ...LEVELS.map((l) =>
          h('button', { class: `level-btn lv-${l.d}`, onclick: () => void make({ level: l.d }) }, friendFace(l.face, 44), h('span', { class: 'level-name' }, l.label), h('span', { class: 'level-coins' }, `+${fmtCoins(COINS[l.d])} 🪙`)),
        ),
      ),
    );
  } else if (nav.game === 'bingo') {
    makePanel.append(
      h('div', { class: 'menu-sub dark small' }, 'How fast are the duck friends in empty seats?'),
      h(
        'div',
        { class: 'level-list' },
        ...LEVELS.map((l) =>
          h('button', { class: `level-btn lv-${l.d}`, onclick: () => void make({ bingo: l.d }) }, friendFace(l.face, 44), h('span', { class: 'level-name' }, l.label), h('span', { class: 'level-coins' }, `+${fmtCoins(BINGO_COINS[l.d])} 🪙`)),
        ),
      ),
    );
  } else if (nav.game === 'ttt') {
    makePanel.append(h('button', { class: 'big-btn', onclick: () => void make({ game: GAMES.ttt }) }, `Make a room`), h('div', { class: 'menu-sub dark small' }, `Winner gets ${pays(GAMES.ttt)}`));
  } else if (nav.game === 'dots') {
    makePanel.append(variantButtons('dots', (g) => void make({ game: g })), h('div', { class: 'menu-sub dark small' }, `Winner gets ${pays(GAMES.dots3)} for Small, ${pays(GAMES.dots5)} for Big`));
  } else {
    makePanel.append(variantButtons('ships', (g) => void make({ game: g })), h('div', { class: 'menu-sub dark small' }, `Winner gets ${pays(GAMES.shipsOne)}`));
  }

  const rooms = h('div', { class: 'room-list' }, h('div', { class: 'menu-sub dark small' }, 'Looking for rooms…'));
  const refresh = async () => {
    const all = await nav.list();
    const open = (all ?? []).filter((r) => r.phase === 'lobby');
    rooms.replaceChildren(
      ...(all === null
        ? [h('div', { class: 'menu-sub dark small' }, 'Can’t see the rooms right now.')]
        : open.length === 0
          ? [h('div', { class: 'menu-sub dark small' }, 'No rooms yet. Make one, or ask someone to!')]
          : open.map((r) =>
              h(
                'button',
                { class: 'room-btn', onclick: () => nav.join(r) },
                h('span', { class: 'room-who' }, r.makerName),
                h('span', { class: 'room-code' }, showRoomCode(r.code)),
                h('span', { class: 'room-count' }, `${roomGame(r)} · ${r.humans} of ${r.game && !roomLevel(r.game) ? 2 : 4}`),
              ),
            )),
    );
  };
  void refresh();
  const timer = window.setInterval(() => void refresh(), LIST_EVERY_MS);

  const input = h('input', {
    class: 'name-input code-input',
    placeholder: 'DUCK 42',
    'aria-label': 'Room code',
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: 'false',
    maxlength: 12,
  }) as HTMLInputElement;
  const joinBtn = h('button', { class: 'small-btn' }, 'Join') as HTMLButtonElement;
  const joinTyped = () => {
    const code = normalizeRoomCode(input.value);
    if (!code) {
      note.textContent = 'A room code is a word and 2 numbers, like DUCK 42.';
      return;
    }
    nav.joinCode(code);
  };
  joinBtn.addEventListener('click', joinTyped);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinTyped();
  });

  const el = page(
    'together',
    header(() => nav.back(), 'Play together'),
    h('div', { class: 'panel' }, h('div', { class: 'menu-sub dark' }, 'Join a room'), rooms, h('div', { class: 'code-row' }, input, joinBtn)),
    note,
    h('div', { class: 'panel' }, h('div', { class: 'menu-sub dark' }, nav.game === 'quack' ? 'Make a Quack! room' : nav.game === 'bingo' ? 'Make a bingo room' : `Make a ${PAGES[nav.game].name} room`), makePanel),
  );
  return { el, destroy: () => window.clearInterval(timer) };
}
