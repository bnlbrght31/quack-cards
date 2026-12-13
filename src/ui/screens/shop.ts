// The shop: card backs and tables, bought with coins, then tapped to use.
import { SHOP, type ShopItem } from '../../game/shop';
import { balance, fmtCoins, type Player } from '../../game/save';
import { cardBack } from '../card-view';
import { h, type Screen } from '../dom';
import { tableClass } from '../themes';
import { coinPill, confirmBox, header, page } from './common';

export interface ShopNav {
  player(): Player;
  buy(itemId: string): boolean;
  equip(itemId: string): void;
  showHome(): void;
  sound(kind: 'buy' | 'nope' | 'tap'): void;
}

export function shopScreen(nav: ShopNav, tab: 'back' | 'table' = 'back'): Screen {
  const root = page('shop', null);
  const draw = () => {
    const p = nav.player();
    const tabs = h(
      'div',
      { class: 'tabs' },
      h('button', { class: `tab${tab === 'back' ? ' on' : ''}`, onclick: () => ((tab = 'back'), draw()) }, 'Card backs'),
      h('button', { class: `tab${tab === 'table' ? ' on' : ''}`, onclick: () => ((tab = 'table'), draw()) }, 'Tables'),
    );
    const grid = h('div', { class: 'shop-grid' }, ...SHOP.filter((i) => i.kind === tab).map((i) => tile(i, p)));
    root.replaceChildren(header(() => nav.showHome(), 'Shop', coinPill(p)), h('div', { class: 'menu-body' }, tabs, grid));
  };
  const tile = (item: ShopItem, p: Player): HTMLElement => {
    const owned = !!p.owned[item.id];
    const using = p.equipped[item.kind] === item.id;
    const preview =
      item.kind === 'back'
        ? h('div', { class: 'preview' }, cardBack(item.id, 62))
        : h('div', { class: `preview table-swatch ${tableClass(item.id)}` });
    let action: HTMLElement;
    if (using) action = h('span', { class: 'shop-state using' }, '✓ Using');
    else if (owned) action = h('button', { class: 'shop-btn use', onclick: () => (nav.equip(item.id), nav.sound('tap'), draw()) }, 'Use');
    else {
      const afford = balance(p) >= item.price;
      action = h(
        'button',
        {
          class: `shop-btn buy${afford ? '' : ' short'}`,
          onclick: () => {
            if (!afford) {
              nav.sound('nope');
              return;
            }
            confirmBox(root, `Buy ${item.name}?`, `It costs ${fmtCoins(item.price)} coins.`, `Buy for ${fmtCoins(item.price)} 🪙`, () => {
              if (nav.buy(item.id)) {
                nav.sound('buy');
                nav.equip(item.id);
              }
              draw();
            });
          },
        },
        `🪙 ${fmtCoins(item.price)}`,
      );
    }
    return h('div', { class: `shop-tile${using ? ' using' : ''}` }, preview, h('div', { class: 'shop-name' }, item.name), action);
  };
  draw();
  return { el: root };
}
