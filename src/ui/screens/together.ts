// Play together: make a room (pick the bots' level) or join one, from the family's open rooms or
// by typing its code.
import type { FriendId } from '../../engine/cards';
import type { Difficulty } from '../../engine/game';
import { normalizeRoomCode, showRoomCode } from '../../engine/room-protocol';
import { COINS, fmtCoins } from '../../game/save';
import type { RoomEntry } from '../../sync/rooms-api';
import { h, type Screen } from '../dom';
import { friendFace, header, page } from './common';

export interface TogetherNav {
  showHome(): void;
  /** Make a room; resolves with a message for the kid if it couldn't. */
  make(level: Difficulty): Promise<string | null>;
  join(code: string): void;
  list(): Promise<RoomEntry[] | null>;
}

const LEVELS: { d: Difficulty; label: string; face: FriendId }[] = [
  { d: 'easy', label: 'Easy', face: 'cow' },
  { d: 'medium', label: 'Medium', face: 'mono' },
  { d: 'hard', label: 'Hard', face: 'bull' },
];

const LIST_EVERY_MS = 5000;

export function togetherScreen(nav: TogetherNav): Screen {
  const note = h('div', { class: 'together-note', role: 'status' });
  const levelBtns = LEVELS.map((l) => {
    const b = h(
      'button',
      { class: `level-btn lv-${l.d}` },
      friendFace(l.face, 44),
      h('span', { class: 'level-name' }, l.label),
      h('span', { class: 'level-coins' }, `+${fmtCoins(COINS[l.d])} 🪙`),
    ) as HTMLButtonElement;
    b.addEventListener('click', async () => {
      levelBtns.forEach((x) => (x.disabled = true));
      note.textContent = 'Making a room…';
      const err = await nav.make(l.d);
      if (err) {
        note.textContent = err;
        levelBtns.forEach((x) => (x.disabled = false));
      }
    });
    return b;
  });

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
                { class: 'room-btn', onclick: () => nav.join(r.code) },
                h('span', { class: 'room-who' }, `${r.makerName}’s room`),
                h('span', { class: 'room-code' }, showRoomCode(r.code)),
                h('span', { class: 'room-count' }, `${r.humans} of 4`),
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
    nav.join(code);
  };
  joinBtn.addEventListener('click', joinTyped);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinTyped();
  });

  const el = page(
    'together',
    header(() => nav.showHome(), 'Play together'),
    h('div', { class: 'panel' }, h('div', { class: 'menu-sub dark' }, 'Join a room'), rooms, h('div', { class: 'code-row' }, input, joinBtn)),
    note,
    h('div', { class: 'panel' }, h('div', { class: 'menu-sub dark' }, 'Make a room'), h('div', { class: 'menu-sub dark small' }, 'Pick how hard the bots are'), h('div', { class: 'level-list' }, ...levelBtns)),
  );
  return { el, destroy: () => window.clearInterval(timer) };
}
