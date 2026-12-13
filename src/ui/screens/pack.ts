// Opening a pack: tap the pack, then its 5 cards flip over one by one (new ones last, gold last of
// all). New cards say NEW!, gold ones shine.
import { cardCounts, collectionCard, packKind, unopenedPacks } from '../../game/collection';
import type { Player } from '../../game/save';
import { cardBackFace, collectibleCard } from '../collection-view';
import { h, type Screen } from '../dom';
import { header, page } from './common';

export interface PackNav {
  player(): Player;
  /** Open the pack and return its cards (null if it can't be opened any more). */
  open(packId: string): string[] | null;
  showPack(): void;
  showBinder(): void;
  showHome(): void;
  sound(kind: 'open' | 'flip' | 'new' | 'gold' | 'done'): void;
}

const FLIP_MS = 550;

export function packScreen(nav: PackNav, wanted?: string): Screen {
  const waiting = unopenedPacks(nav.player());
  const packId = wanted && waiting.includes(wanted) ? wanted : waiting[0];
  if (!packId) return { el: page('pack', header(() => nav.showHome(), 'Packs'), h('div', { class: 'menu-sub' }, 'No packs to open. Win 2 games for a new one!')) };
  const gold = packKind(packId) === 'gold';
  const timers: number[] = [];
  const body = h('div', { class: 'pack-stage' });
  const wrapper = h(
    'button',
    { class: `pack-wrap${gold ? ' gold' : ''}`, 'aria-label': `Open the ${gold ? 'gold ' : ''}pack` },
    h('img', { src: './faces/captain_happy.png', alt: '', draggable: 'false' }),
    h('span', { class: 'pack-label' }, gold ? 'GOLD PACK' : 'QUACK! PACK'),
  );
  body.append(wrapper, h('div', { class: 'menu-sub' }, 'Tap to open!'));

  wrapper.addEventListener('click', () => {
    const before = cardCounts(nav.player());
    const cards = nav.open(packId);
    if (!cards) return nav.showHome();
    nav.sound('open');
    // Repeats first, then new cards, gold last.
    const rank = (id: string) => (collectionCard(id)?.gold ? 2 : 0) + (before.has(id) ? 0 : 1);
    const order = [...cards].sort((a, b) => rank(a) - rank(b));
    const slots = order.map(() => h('div', { class: 'pack-slot' }, cardBackFace(gold)));
    const row = h('div', { class: 'pack-cards' }, ...slots);
    const buttons = h('div', { class: 'home-buttons pack-after' });
    body.replaceChildren(row, buttons);
    let shown = 0;
    const flip = () => {
      if (shown >= order.length) return;
      const id = order[shown];
      const isNew = !before.has(id);
      slots[shown].replaceChildren(collectibleCard(id, { isNew }));
      slots[shown].classList.add('flipped');
      nav.sound(collectionCard(id)?.gold ? 'gold' : isNew ? 'new' : 'flip');
      shown++;
      if (shown === order.length) finish();
    };
    const finish = () => {
      const more = unopenedPacks(nav.player()).length;
      buttons.replaceChildren(
        ...(more ? [h('button', { class: 'big-btn pack-btn', onclick: () => nav.showPack() }, `📦 Open next pack${more > 1 ? ` (${more})` : ''}`)] : []),
        h('button', { class: more ? 'big-btn alt' : 'big-btn', onclick: () => nav.showBinder() }, '📒 Binder'),
        h('button', { class: 'big-btn alt', onclick: () => nav.showHome() }, 'Home'),
      );
      nav.sound('done');
    };
    // Tapping hurries the flips along.
    row.addEventListener('click', flip);
    order.forEach((_, i) => timers.push(window.setTimeout(flip, 500 + i * FLIP_MS)));
  });

  return {
    el: page(`pack${gold ? ' gold' : ''}`, header(() => nav.showHome(), gold ? 'Gold pack' : 'New pack'), body),
    destroy: () => timers.forEach((t) => window.clearTimeout(t)),
  };
}
