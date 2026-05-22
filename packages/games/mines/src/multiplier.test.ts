import { describe, expect, it } from 'vitest';
import { floorMultiplier, maxSafeReveals, minesMultiplier } from './multiplier';

describe('minesMultiplier', () => {
  it('returns 1.00 when safeCount = 0 (round not started)', () => {
    expect(minesMultiplier(0, 1)).toBe(1.0);
    expect(minesMultiplier(0, 24)).toBe(1.0);
  });

  it('matches known canonical value for 1 mine, 1 safe reveal (≈ 1.03×)', () => {
    // 0.99 × 25/24 ≈ 1.03125
    const m = minesMultiplier(1, 1);
    expect(m).toBeCloseTo(1.03125, 4);
  });

  it('matches known canonical value for 3 mines, 1 safe reveal (≈ 1.12×)', () => {
    // 0.99 × 25/22 ≈ 1.125
    const m = minesMultiplier(1, 3);
    expect(m).toBeCloseTo((0.99 * 25) / 22, 6);
  });

  it('matches known canonical value for 1 mine, max safe (24 reveals) (≈ 24.75×)', () => {
    // Walking the formula: each step (25-i)/(24-i) telescopes to 25/(25-24) = 25.
    // 0.99 × 25 = 24.75.
    const m = minesMultiplier(24, 1);
    expect(m).toBeCloseTo(24.75, 6);
  });

  it('matches canonical value for 24 mines, 1 safe reveal (≈ 24.75×)', () => {
    // 0.99 × 25/1 = 24.75.
    const m = minesMultiplier(1, 24);
    expect(m).toBeCloseTo(24.75, 6);
  });

  it('is strictly monotonically increasing in safeCount (3 mines)', () => {
    let prev = 0;
    for (let k = 0; k <= 22; k++) {
      const m = minesMultiplier(k, 3);
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
  });

  it('is strictly monotonically increasing in mineCount for fixed safeCount', () => {
    let prev = 0;
    for (let mines = 1; mines <= 20; mines++) {
      const m = minesMultiplier(3, mines);
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
  });

  it('RTP check: payout × P(safe) is constant per step at HOUSE_EDGE', () => {
    // After a single safe reveal with `m` mines, probability of getting that
    // safe reveal was (25 - m) / 25. Expected return = multiplier × P =
    // HOUSE_EDGE × C(25,1)/C(25-m,1) × (25-m)/25 = HOUSE_EDGE.
    for (let m = 1; m <= 24; m++) {
      const ev = minesMultiplier(1, m) * ((25 - m) / 25);
      expect(ev).toBeCloseTo(0.99, 6);
    }
  });

  it('throws on out-of-range mineCount', () => {
    expect(() => minesMultiplier(1, 0)).toThrow(/mineCount/);
    expect(() => minesMultiplier(1, 25)).toThrow(/mineCount/);
    expect(() => minesMultiplier(1, -1)).toThrow(/mineCount/);
  });

  it('throws when safeCount exceeds the available safe tiles', () => {
    expect(() => minesMultiplier(23, 3)).toThrow(/safeCount/);
    expect(() => minesMultiplier(2, 24)).toThrow(/safeCount/);
  });

  it('throws on non-integer safeCount', () => {
    expect(() => minesMultiplier(2.5, 3)).toThrow(/safeCount/);
    expect(() => minesMultiplier(-1, 3)).toThrow(/safeCount/);
  });
});

describe('floorMultiplier', () => {
  it('truncates to 2 decimal places, never rounds up', () => {
    expect(floorMultiplier(1.234)).toBe(1.23);
    expect(floorMultiplier(1.999)).toBe(1.99);
    expect(floorMultiplier(2.0)).toBe(2.0);
  });
});

describe('maxSafeReveals', () => {
  it('returns 25 - mineCount', () => {
    expect(maxSafeReveals(1)).toBe(24);
    expect(maxSafeReveals(3)).toBe(22);
    expect(maxSafeReveals(24)).toBe(1);
  });
});
