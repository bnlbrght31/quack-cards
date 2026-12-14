// A Play together room before (and between) games: the room code to read out, the four seats around
// a table (you at the bottom, your teammate across), and Start for the person who made it.
import { FRIEND_NAMES } from '../../engine/cards';
import { showRoomCode, type RoomMsg } from '../../engine/room-protocol';
import { h, type Screen } from '../dom';
import { friendFace, header, page } from './common';

export interface LobbyNav {
  connected(): boolean;
  sit(seat: number): void;
  start(): void;
  again(): void;
  leave(): void;
}

const LEVEL_NAME = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
const SPOT = ['bottom', 'left', 'top', 'right'];

export function lobbyScreen(nav: LobbyNav, msg: RoomMsg | null): Screen {
  if (!msg) {
    return {
      el: page('lobby', header(() => nav.leave(), 'Play together'), h('div', { class: 'menu-sub' }, nav.connected() ? 'Joining…' : 'Connecting…')),
    };
  }
  const lobby = msg.phase === 'lobby';
  const people = msg.seats.filter((s) => s && !s.bot).length;
  const maker = msg.seats[msg.maker];
  const isMaker = msg.you === msg.maker;

  const seatEl = (abs: number) => {
    const local = (abs - msg.you + 4) % 4;
    const s = msg.seats[abs];
    const team = local % 2 === 0 ? 'Your team' : 'Other team';
    if (!s) {
      return h(
        'button',
        { class: `lobby-seat open spot-${SPOT[local]}`, disabled: !lobby, onclick: () => nav.sit(abs), 'aria-label': `Open seat, ${team}. Tap to sit here.` },
        h('span', { class: 'lobby-q' }, '+'),
        h('span', { class: 'lobby-name' }, lobby ? 'Sit here' : 'Bot'),
        h('small', {}, team),
      );
    }
    const label = abs === msg.you ? 'You' : s.name;
    const status = s.bot ? ' 🤖' : s.connected ? '' : ' 💤';
    return h(
      'div',
      { class: `lobby-seat spot-${SPOT[local]}${abs === msg.you ? ' me' : ''}` },
      friendFace(s.avatar, 54),
      h('span', { class: 'lobby-name' }, `${label}${status}`),
      h('small', {}, team),
    );
  };

  const bots = 4 - people;
  const action = lobby
    ? isMaker
      ? h('button', { class: 'big-btn', disabled: people < 2, onclick: () => nav.start() }, people < 2 ? 'Waiting for someone to join…' : `Start${bots ? ` (${bots} bot${bots > 1 ? 's' : ''})` : ''}`)
      : h('div', { class: 'menu-sub' }, `Waiting for ${maker?.name ?? 'the room maker'} to start…`)
    : isMaker
      ? h('button', { class: 'big-btn', onclick: () => nav.again() }, 'Play again')
      : h('div', { class: 'menu-sub' }, `Waiting for ${maker?.name ?? 'the room maker'} to play again…`);

  const el = page(
    'lobby',
    header(() => nav.leave(), 'Play together'),
    nav.connected() ? null : h('div', { class: 'lobby-offline', role: 'status' }, 'Reconnecting…'),
    h(
      'div',
      { class: 'code-card' },
      h('div', { class: 'code-label' }, 'Room code'),
      h('div', { class: 'code-big', 'aria-label': `Room code ${showRoomCode(msg.code).split('').join(' ')}` }, showRoomCode(msg.code)),
      h('div', { class: 'code-hint' }, `Others tap Play together → Join · Bots: ${LEVEL_NAME[msg.level]}`),
    ),
    h('div', { class: 'lobby-table' }, h('div', { class: 'lobby-felt' }, friendFace('captain', 40, 'happy')), ...[0, 1, 2, 3].map(seatEl)),
    lobby ? h('div', { class: 'menu-sub small' }, 'Sitting across from someone makes you a team.') : null,
    h('div', { class: 'home-buttons' }, action, h('button', { class: 'big-btn alt', onclick: () => nav.leave() }, 'Leave room')),
  );
  return { el };
}

/** Names for a seat as the game table shows it. */
export function seatName(s: RoomMsg['seats'][number]): string {
  if (!s) return '';
  return s.bot ? s.name || FRIEND_NAMES[s.avatar] : s.connected ? s.name : `${s.name} 💤`;
}

const GONE_TEXT = {
  'not-found': 'That room isn’t open. Check the code?',
  full: 'That room is full (4 players).',
  started: 'That game already started. Ask for a new room!',
  closed: 'The room closed.',
} as const;

/** The room couldn't be joined or has closed. */
export function goneScreen(why: keyof typeof GONE_TEXT, onHome: () => void, onTogether: () => void): Screen {
  return {
    el: page(
      'lobby',
      header(onHome, 'Play together'),
      h('div', { class: 'menu-sub' }, GONE_TEXT[why] ?? GONE_TEXT.closed),
      h('div', { class: 'home-buttons' }, h('button', { class: 'big-btn', onclick: onTogether }, '👫 Play together'), h('button', { class: 'big-btn alt', onclick: onHome }, 'Home')),
    ),
  };
}
