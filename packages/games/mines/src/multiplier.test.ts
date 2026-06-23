import { describe, expect, it } from 'vitest';
import { floorMultiplier, maxMultiplier, minesMultiplier } from './multiplier';
import { MINES_HOUSE_EDGE } from './types';

describe('minesMultiplier', () => {
  it('returns 1.0 when no tiles have been revealed', () => {
    expect(minesMultiplier(0, 3, 5)).toBe(1.0);
  });

  it('applies the canonical formula at k=1 with the house edge (5×5)', () => {
    const expected = MINES_HOUSE_EDGE * (25 / 22);
    expect(minesMultiplier(1, 3, 5)).toBeCloseTo(expected, 10);
  });

  it('grows monotonically as more safe tiles are revealed', () => {
    let prev = 0;
    for (let k = 0; k <= 22; k++) {
      const m = minesMultiplier(k, 3, 5);
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
  });

  it('handles 3×3 grids', () => {
    // T=9, m=2 → k=1: 0.99 × 9/7
    expect(minesMultiplier(1, 2, 3)).toBeCloseTo(0.99 * (9 / 7), 10);
    expect(maxMultiplier(2, 3)).toBeGreaterThan(0);
  });

  it('handles 7×7 grids', () => {
    // T=49, m=5 → k=1: 0.99 × 49/44
    expect(minesMultiplier(1, 5, 7)).toBeCloseTo(0.99 * (49 / 44), 10);
    expect(maxMultiplier(5, 7)).toBeGreaterThan(maxMultiplier(5, 5));
  });

  it('higher mine counts grow the multiplier faster', () => {
    expect(minesMultiplier(1, 10, 5)).toBeGreaterThan(minesMultiplier(1, 3, 5));
  });

  it('throws when safeCount exceeds the maximum reveals for the mine count', () => {
    expect(() => minesMultiplier(23, 3, 5)).toThrow();
    expect(() => minesMultiplier(8, 2, 3)).toThrow(); // 3×3: only 7 safe with 2 mines
  });

  it('throws on invalid mineCount', () => {
    expect(() => minesMultiplier(1, 0, 5)).toThrow();
    expect(() => minesMultiplier(1, 25, 5)).toThrow();
    expect(() => minesMultiplier(1, 9, 3)).toThrow();
  });
});

describe('floorMultiplier', () => {
  it('floors to 2 decimal places — never overstates', () => {
    expect(floorMultiplier(1.999_999)).toBe(1.99);
    expect(floorMultiplier(2.345)).toBe(2.34);
    expect(floorMultiplier(1.0)).toBe(1.0);
  });
});

describe('maxMultiplier', () => {
  it('returns the multiplier for clearing every safe tile (5×5, 3 mines)', () => {
    const expected = floorMultiplier(minesMultiplier(22, 3, 5));
    expect(maxMultiplier(3, 5)).toBe(expected);
  });

  it('is enormous for high mine counts', () => {
    expect(maxMultiplier(24, 5)).toBe(24.75);
  });
});
