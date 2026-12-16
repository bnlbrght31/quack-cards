import { describe, expect, it } from 'vitest';
import type { Difficulty } from './game';
import { playGame } from './simulate';

function winRate(d: Difficulty, games: number): { rate: number; maxTurns: number } {
  let wins = 0;
  let maxTurns = 0;
  for (let seed = 1; seed <= games; seed++) {
    const r = playGame(seed, d, 'medium');
    expect(r.winner).not.toBe(-1);
    if (r.winner === 0) wins++;
    maxTurns = Math.max(maxTurns, r.turns);
  }
  return { rate: wins / games, maxTurns };
}

describe('balance (a medium-strength kid with the partner)', () => {
  it('games always finish under 1000 turns', () => {
    for (const d of ['easy', 'medium', 'hard'] as const) expect(winRate(d, 300).maxTurns).toBeLessThan(1000);
  }, 60_000);

  it('win rates for team 0 with a medium-strength kid', () => {
    const easy = winRate('easy', 2000).rate;
    const medium = winRate('medium', 2000).rate;
    const hard = winRate('hard', 2000).rate;
    console.log(`win rates — easy ${easy.toFixed(3)}, medium ${medium.toFixed(3)}, hard ${hard.toFixed(3)}`);
    expect(easy).toBeGreaterThanOrEqual(0.62);
    expect(medium).toBeGreaterThanOrEqual(0.45);
    expect(medium).toBeLessThanOrEqual(0.7);
    expect(hard).toBeLessThanOrEqual(0.55);
    expect(easy).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(hard);
  }, 60_000);
});
