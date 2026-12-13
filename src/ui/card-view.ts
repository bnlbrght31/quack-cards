// Drawing a card (face or back) as DOM. Sizes are set in px by the caller's layout, so the fan
// math and the CSS always agree.
import { cardFriend, cardLabel, isWild, type Card, type FriendId } from '../engine/cards';
import { h } from './dom';

export const CARD_RATIO = 1.45;

export function faceUrl(friend: FriendId, mood: '' | 'happy' | 'cry' = ''): string {
  return `./faces/${friend}${mood ? `_${mood}` : ''}.png`;
}

/** The friend on a card back item id like "back-cow". */
export function backFriend(backId: string): FriendId {
  return backId.slice('back-'.length) as FriendId;
}

export function sizeCard(el: HTMLElement, w: number): HTMLElement {
  el.style.width = `${w}px`;
  el.style.height = `${Math.round(w * CARD_RATIO)}px`;
  el.style.setProperty('--cw', `${w}px`);
  return el;
}

export function cardFace(card: Card, w: number): HTMLElement {
  const label = cardLabel(card);
  const friend = cardFriend(card);
  const el = h(
    'div',
    {
      class: `card face ${isWild(card) ? 'c-wild' : `c-${card.color}`} k-${card.kind}`,
      'data-id': card.id,
      role: 'img',
      'aria-label': describeCard(card),
    },
    h('span', { class: 'corner' }, label),
    h('div', { class: 'mid' }, h('img', { class: 'mid-face', src: faceUrl(friend), alt: '', draggable: 'false' }), h('span', { class: 'big' }, label)),
  );
  return sizeCard(el, w);
}

export function cardBack(backId: string, w: number): HTMLElement {
  const friend = backFriend(backId);
  const el = h('div', { class: `card back back-${friend}`, role: 'img', 'aria-label': 'card' }, h('img', { class: 'back-face', src: faceUrl(friend), alt: '', draggable: 'false' }));
  return sizeCard(el, w);
}

const KIND_WORDS: Record<string, string> = { skip: 'Skip', reverse: 'Reverse', draw2: 'Draw 2', wild: 'Wild', wild4: 'Wild Draw 4' };

export function describeCard(card: Card): string {
  if (card.kind === 'wild' || card.kind === 'wild4') return KIND_WORDS[card.kind];
  const color = card.color ? card.color[0].toUpperCase() + card.color.slice(1) : '';
  return `${color} ${card.kind === 'num' ? card.value : KIND_WORDS[card.kind]}`;
}
