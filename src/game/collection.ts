// The picture-card collection: 50 cards (10 gold), won in packs of 5.
//
// A regular pack comes with every 2 wins and a gold pack with every day won (daily.ts). Packs
// aren't stored until they're opened: the packs a player has earned are worked out from their
// wins and crowns, and an opened pack is saved with the cards it gave. The collection is every
// card in every opened pack, so two devices merge it by keeping every opened pack.
import type { Rng } from '../engine/rng';
import list from './card-list.json';
import { totalWins, type Player, type SaveData } from './save';

export interface CollectionCard {
  id: string;
  /** Its number in the binder, from 1. */
  no: number;
  name: string;
  gold: boolean;
}

export const CARDS: readonly CollectionCard[] = list.map((c, i) => ({
  id: c.id,
  no: i + 1,
  name: c.name,
  gold: (c as { gold?: boolean }).gold === true,
}));
export const GOLD = CARDS.filter((c) => c.gold);
export const REGULAR = CARDS.filter((c) => !c.gold);
const BY_ID = new Map(CARDS.map((c) => [c.id, c]));
export const collectionCard = (id: string): CollectionCard | undefined => BY_ID.get(id);

export const PACK_SIZE = 5;
export const WINS_PER_PACK = 2;
/** A regular pack's guaranteed new regular cards, and a gold pack's guaranteed new gold. */
export const NEW_REGULAR = 3;
export const NEW_GOLD = 2;
/** Chance that each of a regular pack's other slots is a gold card (about 1 pack in 10). */
export const GOLD_SLOT_CHANCE = 0.05;

export type PackKind = 'regular' | 'gold';
export const packKind = (packId: string): PackKind => (packId.startsWith('g:') ? 'gold' : 'regular');

/** Every pack this player has earned, opened or not: r1, r2… then g:<day> for each day won. */
export function earnedPacks(p: Player): string[] {
  const regular = Array.from({ length: Math.floor(totalWins(p) / WINS_PER_PACK) }, (_, i) => `r${i + 1}`);
  return [...regular, ...Object.keys(p.crowns).sort().map((day) => `g:${day}`)];
}

export const unopenedPacks = (p: Player): string[] => earnedPacks(p).filter((id) => !p.packs[id]);

/** Card id → how many of it the player has. */
export function cardCounts(p: Player): Map<string, number> {
  const counts = new Map<string, number>();
  for (const pack of Object.values(p.packs)) for (const id of pack.cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export const isComplete = (p: Player): boolean => {
  const counts = cardCounts(p);
  return CARDS.every((c) => counts.has(c.id));
};

function sample(ids: string[], n: number, rand: Rng): string[] {
  const pool = [...ids];
  const out: string[] = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

/** The 5 cards in a new pack, given what the player already has. */
export function rollPack(kind: PackKind, counts: Map<string, number>, rand: Rng): string[] {
  const pool = (kind === 'gold' ? GOLD : REGULAR).map((c) => c.id);
  const gold = GOLD.map((c) => c.id);
  const missing = pool.filter((id) => !counts.has(id));
  const picked = sample(missing, kind === 'gold' ? NEW_GOLD : NEW_REGULAR, rand);
  while (picked.length < PACK_SIZE) {
    const from = kind === 'regular' && rand() < GOLD_SLOT_CHANCE ? gold : pool;
    picked.push(...sample(from.filter((id) => !picked.includes(id)), 1, rand));
  }
  return picked;
}

/** Open one of the player's unopened packs, or null when it isn't theirs to open. */
export function openPack(save: SaveData, playerId: string, packId: string, now: string, rand: Rng): { save: SaveData; cards: string[] } | null {
  const p = save.players.find((x) => x.id === playerId);
  if (!p || !unopenedPacks(p).includes(packId)) return null;
  const cards = rollPack(packKind(packId), cardCounts(p), rand);
  const players = save.players.map((x) => (x.id === playerId ? { ...x, packs: { ...x.packs, [packId]: { at: now, cards } } } : x));
  return { save: { ...save, players }, cards };
}
