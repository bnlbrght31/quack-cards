// The deck: 108 cards in four colors plus wilds. Every color and wild kind has a friend whose face
// is printed on it, so color is never the only cue (color-blind players, pre-readers).

export const COLORS = ['red', 'yellow', 'green', 'blue'] as const;
export type Color = (typeof COLORS)[number];

export type Kind = 'num' | 'skip' | 'reverse' | 'draw2' | 'wild' | 'wild4';

export interface Card {
  id: number;
  /** null for wild and wild4 (the color in play is kept on the game, not the card). */
  color: Color | null;
  kind: Kind;
  /** 0–9 for number cards. */
  value?: number;
}

export const FRIENDS = ['captain', 'cow', 'mono', 'bigDino', 'ninaDino', 'bull'] as const;
export type FriendId = (typeof FRIENDS)[number];

export const FRIEND_NAMES: Record<FriendId, string> = {
  captain: 'Captain Quack',
  cow: 'Cow',
  mono: 'Mono',
  bigDino: 'Big Dino',
  ninaDino: 'Niña Dino',
  bull: 'Bull',
};

export const COLOR_FRIEND: Record<Color, FriendId> = {
  red: 'ninaDino',
  yellow: 'captain',
  green: 'bigDino',
  blue: 'cow',
};

export const WILD_FRIEND: Record<'wild' | 'wild4', FriendId> = { wild: 'mono', wild4: 'bull' };

/** The friend printed on a card. */
export function cardFriend(card: Card): FriendId {
  if (card.kind === 'wild' || card.kind === 'wild4') return WILD_FRIEND[card.kind];
  return COLOR_FRIEND[card.color as Color];
}

export function makeDeck(): Card[] {
  const cards: Card[] = [];
  const add = (color: Color | null, kind: Kind, value?: number) =>
    cards.push(value === undefined ? { id: cards.length, color, kind } : { id: cards.length, color, kind, value });
  for (const color of COLORS) {
    add(color, 'num', 0);
    for (let v = 1; v <= 9; v++) {
      add(color, 'num', v);
      add(color, 'num', v);
    }
    for (const kind of ['skip', 'reverse', 'draw2'] as const) {
      add(color, kind);
      add(color, kind);
    }
  }
  for (let i = 0; i < 4; i++) add(null, 'wild');
  for (let i = 0; i < 4; i++) add(null, 'wild4');
  return cards;
}

const LABELS: Record<Exclude<Kind, 'num'>, string> = { skip: '⊘', reverse: '⇄', draw2: '+2', wild: 'W', wild4: '+4' };

export function cardLabel(card: Card): string {
  return card.kind === 'num' ? String(card.value) : LABELS[card.kind];
}

export function isDraw(card: Card): boolean {
  return card.kind === 'draw2' || card.kind === 'wild4';
}

export function isWild(card: Card): boolean {
  return card.kind === 'wild' || card.kind === 'wild4';
}

const KIND_ORDER: Record<Kind, number> = { num: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };

/** A hand in display order: red, yellow, green, blue, then wilds; numbers low to high, then actions. */
export function sortHand(cards: readonly Card[]): Card[] {
  const colorRank = (c: Card) => (c.color === null ? COLORS.length : COLORS.indexOf(c.color));
  return [...cards].sort((a, b) => colorRank(a) - colorRank(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.value ?? 0) - (b.value ?? 0) || a.id - b.id);
}
