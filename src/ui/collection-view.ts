// How a collection card looks: its picture, number and name, with a shiny frame when gold.
import { collectionCard } from '../game/collection';
import { h } from './dom';

export const cardArt = (id: string): string => `./cards/${id}.jpg`;

export function collectibleCard(id: string, opts: { big?: boolean; isNew?: boolean; count?: number } = {}): HTMLElement {
  const c = collectionCard(id);
  if (!c) return h('div', { class: 'cc missing' });
  return h(
    'div',
    { class: `cc${c.gold ? ' gold' : ''}${opts.big ? ' cc-big' : ''}`, role: 'img', 'aria-label': `${c.gold ? 'Gold card' : 'Card'} ${c.no}: ${c.name}` },
    h('img', { class: 'cc-art', src: cardArt(id), alt: '', draggable: 'false', loading: 'lazy' }),
    h('span', { class: 'cc-no' }, `#${c.no}`),
    h('span', { class: 'cc-name' }, c.name),
    opts.isNew ? h('span', { class: 'cc-new' }, 'NEW!') : null,
    opts.count && opts.count > 1 ? h('span', { class: 'cc-count' }, `×${opts.count}`) : null,
  );
}

/** An empty slot in the binder for a card not found yet. */
export function missingCard(no: number, gold: boolean): HTMLElement {
  return h('div', { class: `cc missing${gold ? ' gold' : ''}`, 'aria-label': `Card ${no}: not found yet` }, h('span', { class: 'cc-q' }, '?'), h('span', { class: 'cc-no' }, `#${no}`));
}

/** The back of a card in a pack, before it flips. */
export function cardBackFace(gold: boolean): HTMLElement {
  return h('div', { class: `cc back${gold ? ' gold' : ''}` }, h('img', { class: 'cc-back-face', src: './faces/captain_happy.png', alt: '', draggable: 'false' }));
}
