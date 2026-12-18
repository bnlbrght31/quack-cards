// Bits every menu screen shares.
import { FRIEND_NAMES, type FriendId } from '../../engine/cards';
import type { Difficulty } from '../../engine/game';
import { showRoomCode } from '../../engine/room-protocol';
import { isComplete } from '../../game/collection';
import { balance, fmtCoins, type Player } from '../../game/save';
import { hasTree } from '../../game/streak';
import { faceUrl } from '../card-view';
import { h } from '../dom';

/** A menu page: felt background, a header row, and scrolling content. */
export function page(cls: string, header: HTMLElement | null, ...kids: (HTMLElement | null | false)[]): HTMLElement {
  return h('div', { class: `screen menu ${cls}` }, header, h('div', { class: 'menu-body' }, ...kids));
}

export function header(onBack: (() => void) | null, title: string, right: HTMLElement | null = null): HTMLElement {
  return h(
    'div',
    { class: 'menu-head' },
    onBack ? h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: onBack }, '‹') : h('span', { class: 'icon-space' }),
    h('div', { class: 'menu-title' }, title),
    right ?? h('span', { class: 'icon-space' }),
  );
}

export function coinPill(p: Player): HTMLElement {
  return h('div', { class: 'coin-pill', 'aria-label': `${fmtCoins(balance(p))} coins` }, '🪙 ', fmtCoins(balance(p)));
}

export function friendFace(f: FriendId, size: number, mood: '' | 'happy' | 'cry' = ''): HTMLElement {
  const img = h('img', { class: 'face-img', src: faceUrl(f, mood), alt: FRIEND_NAMES[f], draggable: 'false' });
  img.style.width = img.style.height = `${size}px`;
  return img;
}

/** A player's picture, with a star once they've found every card and a tree for the Christmas challenge. */
export function playerFace(p: Player, size: number): HTMLElement {
  const face = friendFace(p.avatar, size);
  const badge = (cls: string, label: string, icon: string) => {
    const el = h('span', { class: cls, role: 'img', 'aria-label': label }, icon);
    el.style.fontSize = `${Math.max(14, Math.round(size * 0.38))}px`;
    return el;
  };
  const star = isComplete(p) ? badge('set-badge', 'Full card set', '⭐') : null;
  const tree = hasTree(p) ? badge('tree-badge', 'Christmas challenge tree', '🎄') : null;
  if (!star && !tree) return face;
  return h('span', { class: 'player-face' }, face, star, tree);
}

/**
 * A button that only works when held down for a second, so kids don't wander into the
 * grown-ups screen. A bar fills while it's held. (Same as Plushie Blast's.)
 */
export function holdButton(label: string, onHeld: () => void, holdMs = 1000): HTMLElement {
  let timer = 0;
  const fill = h('span', { class: 'hold-fill' });
  const btn = h('button', { class: 'hold-btn', type: 'button', 'aria-label': `${label} (press and hold)` }, fill, h('span', {}, label));
  const cancel = () => {
    window.clearTimeout(timer);
    btn.classList.remove('holding');
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.classList.add('holding');
    fill.style.transitionDuration = `${holdMs}ms`;
    timer = window.setTimeout(() => {
      cancel();
      onHeld();
    }, holdMs);
  });
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('pointercancel', cancel);
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') onHeld();
  });
  return btn;
}

/** A yes/no box over the current screen. */
export function confirmBox(root: HTMLElement, title: string, text: string, yes: string, onYes: () => void): void {
  const box = h(
    'div',
    { class: 'overlay' },
    h(
      'div',
      { class: 'picker' },
      h('div', { class: 'picker-title' }, title),
      h('p', {}, text),
      h('button', { class: 'big-btn', onclick: () => { box.remove(); onYes(); } }, yes),
      h('button', { class: 'text-btn', onclick: () => box.remove() }, 'Cancel'),
    ),
  );
  root.append(box);
}

/** How hard the bots are, with the friend who stands for each. */
export const LEVELS: { d: Difficulty; label: string; face: FriendId }[] = [
  { d: 'easy', label: 'Easy', face: 'cow' },
  { d: 'medium', label: 'Medium', face: 'mono' },
  { d: 'hard', label: 'Hard', face: 'bull' },
];

/** A room's code in big letters, to read out or text. */
export function codeCard(code: string, hint: string): HTMLElement {
  return h(
    'div',
    { class: 'code-card' },
    h('div', { class: 'code-label' }, 'Room code'),
    h('div', { class: 'code-big', 'aria-label': `Room code ${showRoomCode(code).split('').join(' ')}` }, showRoomCode(code)),
    h('div', { class: 'code-hint' }, hint),
  );
}

/** Coins just won, counting up into the player's total (`total` already includes them). */
export function coinsWon(total: number, coins: number): HTMLElement {
  const start = total - coins;
  const count = h('span', {}, fmtCoins(start));
  const el = h('div', { class: 'result-coins' }, h('div', { class: 'earned' }, `+${fmtCoins(coins)} 🪙`), h('div', { class: 'coin-pill' }, '🪙 ', count));
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0 - 400) / 900);
    count.textContent = fmtCoins(start + Math.max(0, Math.round(coins * k)));
    if (k < 1 && el.isConnected !== false) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return el;
}
