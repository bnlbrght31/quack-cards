// What coins buy: a card back for every friend and a handful of table themes.
import { FRIENDS, FRIEND_NAMES, type FriendId } from '../engine/cards';

export interface ShopItem {
  id: string;
  kind: 'back' | 'table';
  name: string;
  price: number;
  /** The friend on a card back. */
  friend?: FriendId;
}

export const BACK_PRICE = 15000;
export const TABLE_PRICE = 30000;
export const FREE_BACK = 'back-captain';
export const FREE_TABLE = 'table-felt';

const TABLES: [string, string][] = [
  ['table-felt', 'Green Felt'],
  ['table-beach', 'Beach'],
  ['table-ship', 'Ship Deck'],
  ['table-toys', 'Toy Room'],
  ['table-night', 'Night Sea'],
  ['table-candy', 'Candy'],
];

export const SHOP: ShopItem[] = [
  ...FRIENDS.map((friend) => {
    const id = `back-${friend}`;
    return { id, kind: 'back' as const, name: FRIEND_NAMES[friend], friend, price: id === FREE_BACK ? 0 : BACK_PRICE };
  }),
  ...TABLES.map(([id, name]) => ({ id, kind: 'table' as const, name, price: id === FREE_TABLE ? 0 : TABLE_PRICE })),
];

const BY_ID = new Map(SHOP.map((i) => [i.id, i]));

export const shopItem = (id: string): ShopItem | undefined => BY_ID.get(id);

/** Price of an item; unknown ids (from a newer version) cost nothing here. Christmas streak saves carry their own price. */
export const priceOf = (id: string): number => BY_ID.get(id)?.price ?? savePriceOf(id);

/** A Christmas streak save (streak.ts): `xmas-save:<when>:<price>`. */
export const SAVE_PREFIX = 'xmas-save:';

/** What a streak save costs, read from its id; 0 when it isn't one. */
export function savePriceOf(id: string): number {
  if (!id.startsWith(SAVE_PREFIX)) return 0;
  const price = Number(id.slice(id.lastIndexOf(':') + 1));
  return Number.isSafeInteger(price) && price > 0 ? price : 0;
}
