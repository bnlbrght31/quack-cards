import { describe, expect, it } from 'vitest';
import { newGame } from '../engine/game';
import {
  awardCoins,
  COINS,
  fmtCoins,
  addPlayer,
  award,
  balance,
  buy,
  emptySave,
  equip,
  lifetimeCoins,
  parseGame,
  parseSave,
  removePlayer,
  serializeGame,
  serializeSave,
  totalWins,
  type SaveData,
} from './save';
import { SHOP, priceOf } from './shop';

const NOW = '2026-12-13T12:00:00.000Z';

function withKid(): SaveData {
  return addPlayer({ ...emptySave(), deviceId: 'dev-a' }, 'Sam', 'cow', NOW, 'p1');
}

describe('players', () => {
  it('a new player owns the free back and table and has them equipped', () => {
    const p = withKid().players[0];
    expect(p).toMatchObject({ id: 'p1', name: 'Sam', avatar: 'cow' });
    expect(Object.keys(p.owned).sort()).toEqual(['back-captain', 'table-felt']);
    expect(p.equipped).toMatchObject({ back: 'back-captain', table: 'table-felt' });
    expect(balance(p)).toBe(0);
  });

  it('removing a player remembers the deletion', () => {
    const s = removePlayer(withKid(), 'p1', NOW);
    expect(s.players).toHaveLength(0);
    expect(s.deleted.p1).toBe(NOW);
  });
});

describe('coins', () => {
  it('awardCoins pays coins and counts in the daily race, but is not a win', () => {
    const before = addPlayer(emptySave(), 'Sam', 'cow', '2026-12-16T00:00:00Z', 'p1');
    const p = awardCoins(before, 'p1', 500, '2026-12-16').players[0];
    expect(lifetimeCoins(p)).toBe(500);
    expect(Object.values(p.daily['2026-12-16'])).toEqual([500]);
    expect(totalWins(p)).toBe(0);
  });

  it('award adds 1,000/5,000/10,000 for a win', () => {
    expect(COINS).toEqual({ easy: 1000, medium: 5000, hard: 10000 });
    let s = withKid();
    s = award(s, 'p1', 'easy');
    s = award(s, 'p1', 'medium');
    s = award(s, 'p1', 'hard');
    const p = s.players[0];
    expect(lifetimeCoins(p)).toBe(16000);
    expect(totalWins(p)).toBe(3);
    expect(p.earned).toEqual({ 'dev-a': 16000 });
  });

  it('buy subtracts price and refuses when short or owned', () => {
    let s = withKid();
    expect(buy(s, 'p1', 'back-cow', NOW)).toBeNull(); // 0 coins
    for (let i = 0; i < 2; i++) s = award(s, 'p1', 'hard'); // 20,000
    const bought = buy(s, 'p1', 'back-cow', NOW) as SaveData;
    expect(bought).not.toBeNull();
    expect(balance(bought.players[0])).toBe(20000 - 15000);
    expect(lifetimeCoins(bought.players[0])).toBe(20000);
    expect(buy(bought, 'p1', 'back-cow', NOW)).toBeNull(); // owned
    expect(buy(bought, 'p1', 'table-beach', NOW)).toBeNull(); // 5,000 < 30,000
  });

  it('prices: backs 15,000, tables 30,000, free starters', () => {
    expect(priceOf('back-captain')).toBe(0);
    expect(priceOf('table-felt')).toBe(0);
    expect(SHOP.filter((i) => i.kind === 'back')).toHaveLength(6);
    for (const i of SHOP) if (i.price > 0) expect(i.price).toBe(i.kind === 'back' ? 15000 : 30000);
  });

  it('coin amounts read with commas', () => {
    expect(fmtCoins(0)).toBe('0');
    expect(fmtCoins(1000)).toBe('1,000');
    expect(fmtCoins(125000)).toBe('125,000');
  });

  it('equip only what is owned', () => {
    const s = withKid();
    expect(equip(s, 'p1', 'back-cow', NOW)).toBe(s);
    const e = equip(s, 'p1', 'table-felt', NOW);
    expect(e.players[0].equipped.table).toBe('table-felt');
  });
});

describe('saved games', () => {
  it('game round-trips through serializeGame/parseGame', () => {
    const g = { state: newGame(42), difficulty: 'hard' as const, teammate: 'mono' as const, opponents: ['cow', 'bull'] as ['cow', 'bull'] };
    expect(parseGame(serializeGame(g))).toEqual(g);
    expect(parseGame('nope')).toBeNull();
    expect(parseGame(JSON.stringify({ state: {} }))).toBeNull();
  });

  it('keeps the time left on the game clock, and drops a bad one', () => {
    const g = { state: newGame(42), difficulty: 'hard' as const, teammate: 'mono' as const, opponents: ['cow', 'bull'] as ['cow', 'bull'] };
    expect(parseGame(serializeGame({ ...g, clockMs: 61_500 }))?.clockMs).toBe(61_500);
    expect(parseGame(serializeGame({ ...g, clockMs: -5 }))?.clockMs).toBeUndefined();
    expect(parseGame(JSON.stringify({ ...g, clockMs: 'soon' }))?.clockMs).toBeUndefined();
    expect(parseGame(serializeGame({ ...g, clockMs: 999_999 }))?.clockMs).toBeUndefined();
  });
});

describe('parseSave', () => {
  it('an old save without the collection loads with empty packs, crowns and daily coins', () => {
    const old = { version: 1, deviceId: 'd', deleted: {}, games: {}, players: [{ id: 'p1', name: 'Sam', avatar: 'cow', editedAt: NOW, earned: { d: 5 }, wins: { d: 1 }, owned: {}, equipped: {} }] };
    const p = parseSave(JSON.stringify(old)).players[0];
    expect(p.packs).toEqual({});
    expect(p.crowns).toEqual({});
    expect(p.daily).toEqual({});
  });

  it('keeps good packs, drops bad ones and unknown cards', () => {
    const raw = { players: [{ id: 'p1', name: 'Sam', avatar: 'cow', packs: { r1: { at: NOW, cards: ['c01', 'zzz', 7] }, r2: 'junk', r3: { cards: [] } }, crowns: { '2026-12-12': NOW, bad: 3 }, daily: { '2026-12-12': { d: 1000, e: -4 }, x: 'no' } }] };
    const p = parseSave(JSON.stringify(raw)).players[0];
    expect(p.packs).toEqual({ r1: { at: NOW, cards: ['c01'] } });
    expect(p.crowns).toEqual({ '2026-12-12': NOW });
    expect(p.daily).toEqual({ '2026-12-12': { d: 1000 } });
  });

  it('parseSave tolerates junk → fresh save', () => {
    expect(parseSave(null).players).toEqual([]);
    expect(parseSave('{{{').players).toEqual([]);
    expect(parseSave('{"players": 7}').players).toEqual([]);
  });

  it('round-trips', () => {
    const s = award(withKid(), 'p1', 'easy');
    expect(parseSave(serializeSave(s)).players).toEqual(s.players);
  });
});
