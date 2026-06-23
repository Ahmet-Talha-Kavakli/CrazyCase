import { describe, expect, it } from 'vitest';
import { floorMultiplier, maxMultiplier, rowMultiplier, towerMultiplier } from './multiplier';
import { TOWER_HEIGHT, TOWER_HOUSE_EDGE } from './types';

describe('rowMultiplier', () => {
  it('applies house edge × width / safe', () => {
    expect(rowMultiplier('easy')).toBeCloseTo(TOWER_HOUSE_EDGE * (4 / 3), 10);
    expect(rowMultiplier('medium')).toBeCloseTo(TOWER_HOUSE_EDGE * (3 / 2), 10);
    expect(rowMultiplier('hard')).toBeCloseTo(TOWER_HOUSE_EDGE * (2 / 1), 10);
  });
});

describe('towerMultiplier', () => {
  it('returns 1.0 at safeRows=0', () => {
    expect(towerMultiplier(0, 'medium')).toBe(1.0);
  });

  it('grows monotonically per row', () => {
    let prev = 0;
    for (let k = 0; k <= TOWER_HEIGHT; k++) {
      const m = towerMultiplier(k, 'medium');
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
  });

  it('hard grows fastest', () => {
    expect(towerMultiplier(5, 'hard')).toBeGreaterThan(towerMultiplier(5, 'medium'));
    expect(towerMultiplier(5, 'medium')).toBeGreaterThan(towerMultiplier(5, 'easy'));
  });

  it('throws past height', () => {
    expect(() => towerMultiplier(TOWER_HEIGHT + 1, 'easy')).toThrow();
  });
});

describe('floorMultiplier', () => {
  it('floors to 2 decimal places', () => {
    expect(floorMultiplier(1.999_999)).toBe(1.99);
    expect(floorMultiplier(2.345)).toBe(2.34);
  });
});

describe('maxMultiplier', () => {
  it('hard 8 rows clears above 200×', () => {
    expect(maxMultiplier('hard')).toBeGreaterThan(200);
  });

  it('easy 8 rows around 9×', () => {
    expect(maxMultiplier('easy')).toBeGreaterThan(8);
    expect(maxMultiplier('easy')).toBeLessThan(11);
  });
});
