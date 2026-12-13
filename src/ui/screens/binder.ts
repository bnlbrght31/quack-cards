// The binder: every collection card, found or not. Regular cards first, then gold.
import { CARDS, cardCounts, collectionCard, isComplete, unopenedPacks } from '../../game/collection';
import type { Player } from '../../game/save';
import { collectibleCard, missingCard } from '../collection-view';
import { h, type Screen } from '../dom';
import { header, page } from './common';

export interface BinderNav {
  player(): Player;
  showHome(): void;
  showPack(): void;
  tap(): void;
}

export function binderScreen(nav: BinderNav): Screen {
  const p = nav.player();
  const counts = cardCounts(p);
  const found = CARDS.filter((c) => counts.has(c.id)).length;
  const waiting = unopenedPacks(p).length;
  const slot = (id: string) => {
    const c = collectionCard(id)!;
    if (!counts.has(id)) return missingCard(c.no, c.gold);
    const b = h('button', { class: 'cc-btn', 'aria-label': `${c.name}${(counts.get(id) ?? 0) > 1 ? `, you have ${counts.get(id)}` : ''}` }, collectibleCard(id, { count: counts.get(id) }));
    b.addEventListener('click', () => {
      nav.tap();
      show(id);
    });
    return b;
  };
  const show = (id: string) => {
    const c = collectionCard(id)!;
    const n = counts.get(id) ?? 0;
    const box = h(
      'div',
      { class: 'overlay cc-view', onclick: () => box.remove() },
      h('div', { class: 'cc-view-inner' }, collectibleCard(id, { big: true }), h('div', { class: 'cc-view-note' }, n > 1 ? `You have ${n}` : c.gold ? 'Gold card!' : `Card ${c.no} of ${CARDS.length}`)),
    );
    el.append(box);
  };
  const el = page(
    'binder',
    header(() => nav.showHome(), 'Binder', h('div', { class: 'coin-pill', 'aria-label': `${found} of ${CARDS.length} cards` }, `${found}/${CARDS.length}`)),
    isComplete(p) ? h('div', { class: 'binder-done' }, '⭐ Full set! ⭐') : null,
    waiting ? h('button', { class: 'big-btn pack-btn', onclick: () => nav.showPack() }, `📦 Open pack${waiting > 1 ? ` (${waiting})` : ''}`) : null,
    h('div', { class: 'binder-head' }, 'Cards'),
    h('div', { class: 'binder-grid' }, ...CARDS.filter((c) => !c.gold).map((c) => slot(c.id))),
    h('div', { class: 'binder-head gold' }, 'Gold'),
    h('div', { class: 'binder-grid' }, ...CARDS.filter((c) => c.gold).map((c) => slot(c.id))),
  );
  return { el };
}
