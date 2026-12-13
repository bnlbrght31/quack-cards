import { describe, expect, it } from 'vitest';
import { mergeSaves, syncedPart } from './merge';
import { addPlayer, award, balance, buy, emptySave, equip, lifetimeCoins, removePlayer, type SaveData } from './save';

const T1 = '2026-12-13T10:00:00.000Z';
const T2 = '2026-12-13T11:00:00.000Z';

function device(id: string): SaveData {
  return addPlayer({ ...emptySave(), deviceId: id }, 'Sam', 'cow', T1, 'p1');
}

describe('mergeSaves', () => {
  it('merge: union owned, max per-device earned', () => {
    let a = device('dev-a');
    let b = device('dev-b');
    for (let i = 0; i < 3; i++) a = award(a, 'p1', 'hard'); // 30,000 on a
    b = award(b, 'p1', 'medium'); // 5,000 on b
    a = buy(a, 'p1', 'back-mono', T2) as SaveData;
    b = buy({ ...b, players: b.players.map((p) => ({ ...p, earned: { ...p.earned, 'dev-b': 20000 } })) }, 'p1', 'back-cow', T2) as SaveData;
    const m = mergeSaves(a, b);
    const p = m.players[0];
    expect(p.earned).toEqual({ 'dev-a': 30000, 'dev-b': 20000 });
    expect(lifetimeCoins(p)).toBe(50000);
    expect(Object.keys(p.owned).sort()).toEqual(['back-captain', 'back-cow', 'back-mono', 'table-felt']);
    expect(balance(p)).toBe(50000 - 30000);
    expect(m.deviceId).toBe('dev-a');
  });

  it('the same item bought on two devices is paid once', () => {
    let a = device('dev-a');
    let b = device('dev-b');
    a = award(award(a, 'p1', 'hard'), 'p1', 'hard');
    b = { ...b, players: b.players.map((p) => ({ ...p, earned: { 'dev-a': 20000 } })) };
    a = buy(a, 'p1', 'back-cow', T1) as SaveData;
    b = buy(b, 'p1', 'back-cow', T2) as SaveData;
    const p = mergeSaves(a, b).players[0];
    expect(balance(p)).toBe(5000);
    expect(p.owned['back-cow']).toBe(T1);
  });

  it('balance never negative after merge', () => {
    const a = device('dev-a');
    const b = { ...device('dev-b'), players: device('dev-b').players.map((p) => ({ ...p, owned: { ...p.owned, 'table-candy': T1 } })) };
    expect(balance(mergeSaves(a, b).players[0])).toBe(0);
  });

  it('merge: deleted player stays deleted', () => {
    const a = removePlayer(device('dev-a'), 'p1', T2);
    const b = award(device('dev-b'), 'p1', 'easy');
    expect(mergeSaves(a, b).players).toHaveLength(0);
    expect(mergeSaves(b, a).players).toHaveLength(0);
  });

  it('merge: newer equipped wins', () => {
    let a = award(award(award(device('dev-a'), 'p1', 'hard'), 'p1', 'hard'), 'p1', 'hard');
    a = buy(a, 'p1', 'table-beach', T1) as SaveData;
    const older = equip(a, 'p1', 'table-beach', T1);
    const newer = equip(a, 'p1', 'table-felt', T2);
    expect(mergeSaves(older, newer).players[0].equipped.table).toBe('table-felt');
    expect(mergeSaves(newer, older).players[0].equipped.table).toBe('table-felt');
  });

  it('players only on one side are kept, newest name wins', () => {
    const a = device('dev-a');
    const b = addPlayer({ ...device('dev-b'), players: [{ ...device('dev-b').players[0], name: 'Sammy', editedAt: T2 }] }, 'Jo', 'mono', T1, 'p2');
    const m = mergeSaves(a, b);
    expect(m.players.map((p) => p.name).sort()).toEqual(['Jo', 'Sammy']);
  });

  it('syncedPart leaves out the device id and saved games', () => {
    const s = { ...device('dev-a'), games: { p1: 'x' as never } };
    const part = syncedPart(s) as Record<string, unknown>;
    expect(part.deviceId).toBeUndefined();
    expect(part.games).toBeUndefined();
    expect(part.players).toBeDefined();
  });
});
