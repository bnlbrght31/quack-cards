import { describe, expect, it } from 'vitest';
import { createRng } from '../engine/rng';
import {
  CARDS,
  GOLD,
  REGULAR,
  cardCounts,
  earnedPacks,
  isComplete,
  openPack,
  rollPack,
  unopenedPacks,
} from './collection';
import { addPlayer, award, emptySave, type Player, type SaveData } from './save';

const T = '2026-12-13T10:00:00.000Z';
const ART = Object.keys(import.meta.glob('/public/cards/*.jpg'));
const DAY = '2026-12-13';

function kid(wins = 0): SaveData {
  let s = addPlayer({ ...emptySave(), deviceId: 'dev-a' }, 'Kid', 'cow', T, 'p1');
  for (let i = 0; i < wins; i++) s = award(s, 'p1', 'easy', DAY);
  return s;
}
const me = (s: SaveData): Player => s.players[0];
const owning = (ids: string[]): Map<string, number> => new Map(ids.map((id) => [id, 1]));

describe('catalog', () => {
  it('has 50 cards, 10 of them gold, each with a picture', () => {
    expect(CARDS).toHaveLength(50);
    expect(GOLD).toHaveLength(10);
    expect(REGULAR).toHaveLength(40);
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(50);
    for (const c of CARDS) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(ART).toContain(`/public/cards/${c.id}.jpg`);
    }
    expect(CARDS.map((c) => c.no)).toEqual(CARDS.map((_, i) => i + 1));
  });
});

describe('earning packs', () => {
  it('a regular pack every 2 wins', () => {
    expect(earnedPacks(me(kid(0)))).toEqual([]);
    expect(earnedPacks(me(kid(1)))).toEqual([]);
    expect(earnedPacks(me(kid(5)))).toEqual(['r1', 'r2']);
  });

  it('a gold pack for each day won', () => {
    const p = { ...me(kid(2)), crowns: { '2026-12-11': T, '2026-12-12': T } };
    expect(earnedPacks(p)).toEqual(['r1', 'g:2026-12-11', 'g:2026-12-12']);
  });
});

describe('rolling a pack', () => {
  it('regular: 5 different cards, at least 3 new while 3 are missing', () => {
    const rng = createRng(7);
    for (let n = 0; n < 300; n++) {
      const have = REGULAR.slice(0, n % 38).map((c) => c.id);
      const cards = rollPack('regular', owning(have), rng);
      expect(cards).toHaveLength(5);
      expect(new Set(cards).size).toBe(5);
      expect(cards.filter((id) => !have.includes(id) && REGULAR.some((c) => c.id === id)).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('regular: with only 2 regular cards missing, both come', () => {
    const have = REGULAR.slice(0, 38).map((c) => c.id);
    const cards = rollPack('regular', owning(have), createRng(3));
    expect(cards).toEqual(expect.arrayContaining([REGULAR[38].id, REGULAR[39].id]));
  });

  it('regular: gold turns up in about 1 pack in 10', () => {
    const rng = createRng(11);
    let withGold = 0;
    for (let n = 0; n < 2000; n++) if (rollPack('regular', new Map(), rng).some((id) => GOLD.some((g) => g.id === id))) withGold++;
    expect(withGold / 2000).toBeGreaterThan(0.06);
    expect(withGold / 2000).toBeLessThan(0.14);
  });

  it('gold: 5 different gold cards, at least 2 new', () => {
    const rng = createRng(5);
    for (let n = 0; n < 200; n++) {
      const have = GOLD.slice(0, n % 9).map((c) => c.id);
      const cards = rollPack('gold', owning(have), rng);
      expect(cards).toHaveLength(5);
      expect(new Set(cards).size).toBe(5);
      expect(cards.every((id) => GOLD.some((g) => g.id === id))).toBe(true);
      expect(cards.filter((id) => !have.includes(id)).length).toBeGreaterThanOrEqual(Math.min(2, 10 - have.length));
    }
  });
});

describe('opening packs', () => {
  it('opens an earned pack once and adds its cards', () => {
    const s = kid(4);
    expect(unopenedPacks(me(s))).toEqual(['r1', 'r2']);
    const opened = openPack(s, 'p1', 'r1', T, createRng(1));
    expect(opened).not.toBeNull();
    const p = me(opened!.save);
    expect(opened!.cards).toHaveLength(5);
    expect(p.packs.r1.cards).toEqual(opened!.cards);
    expect(unopenedPacks(p)).toEqual(['r2']);
    expect([...cardCounts(p).keys()].sort()).toEqual([...opened!.cards].sort());
    expect(openPack(opened!.save, 'p1', 'r1', T, createRng(1))).toBeNull(); // already opened
    expect(openPack(s, 'p1', 'r3', T, createRng(1))).toBeNull(); // not earned
  });

  it('counts duplicates across packs', () => {
    const p = { ...me(kid()), packs: { r1: { at: T, cards: ['c01', 'c02'] }, r2: { at: T, cards: ['c01'] } } };
    expect(cardCounts(p).get('c01')).toBe(2);
    expect(cardCounts(p).get('c02')).toBe(1);
  });

  it('complete when every card is owned', () => {
    const all = CARDS.map((c) => c.id);
    const p = me(kid());
    expect(isComplete(p)).toBe(false);
    expect(isComplete({ ...p, packs: { r1: { at: T, cards: all.slice(0, 49) } } })).toBe(false);
    expect(isComplete({ ...p, packs: { r1: { at: T, cards: all } } })).toBe(true);
  });

  it('a full collection still opens packs (all duplicates)', () => {
    const all = CARDS.map((c) => c.id);
    const s = kid(2);
    const full = { ...s, players: [{ ...me(s), packs: { x: { at: T, cards: all } } }] };
    const opened = openPack(full, 'p1', 'r1', T, createRng(2));
    expect(opened!.cards).toHaveLength(5);
  });
});
