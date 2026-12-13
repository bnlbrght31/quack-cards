import { describe, expect, it } from 'vitest';
import { MIN_STEP, fanLayout, fanPositions } from './fan';

describe('fanLayout', () => {
  it('a normal hand fans out on a phone with no scrolling', () => {
    const f = fanLayout(7, 390, 64);
    expect(f.scroll).toBe(false);
    expect(f.angle).toBeLessThanOrEqual(10);
    expect(f.angle).toBeGreaterThan(0);
    expect(64 + 6 * f.step).toBeLessThanOrEqual(390);
  });

  it('a huge hand on a small phone keeps corners readable (scrolls if it must)', () => {
    const f = fanLayout(25, 320, 56);
    expect(f.step >= 14 || f.scroll).toBe(true);
    expect(f.step).toBeGreaterThanOrEqual(MIN_STEP);
  });

  it('tightens before it scrolls', () => {
    const roomy = fanLayout(7, 390, 64);
    const tight = fanLayout(14, 390, 64);
    expect(tight.step).toBeLessThan(roomy.step);
    expect(tight.scroll).toBe(false);
  });

  it('one card or none needs no spread', () => {
    expect(fanLayout(1, 390, 64)).toMatchObject({ scroll: false, angle: 0 });
    expect(fanLayout(0, 390, 64)).toMatchObject({ scroll: false, angle: 0 });
  });
});

describe('fanPositions', () => {
  it('is symmetric and arcs down toward the ends', () => {
    const p = fanPositions(5, 300, 60);
    expect(p).toHaveLength(5);
    expect(p[0].rot).toBeCloseTo(-p[4].rot);
    expect(p[2].rot).toBeCloseTo(0);
    expect(p[0].y).toBeGreaterThan(p[2].y);
    expect(p[0].x).toBeLessThan(p[4].x);
  });

  it('scrolling fans are flat and laid out left to right from 0', () => {
    const p = fanPositions(25, 320, 56);
    expect(p[0].x).toBe(0);
    expect(p.every((q) => q.rot === 0 && q.y === 0)).toBe(true);
  });
});
