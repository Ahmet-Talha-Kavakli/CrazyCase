import { describe, expect, it } from 'vitest';
import { TOWER_DIFFICULTY_CONFIG, TOWER_ROWS } from './config';
import {
  floorMultiplier,
  towerMaxMultiplier,
  towerMultiplier,
  towerMultiplierTable,
  TOWER_HOUSE_EDGE,
} from './multiplier';

describe('towerMultiplier', () => {
  it('returns 1.00 at level 0 for every difficulty', () => {
    expect(towerMultiplier(0, 'easy')).toBe(1.0);
    expect(towerMultiplier(0, 'medium')).toBe(1.0);
    expect(towerMultiplier(0, 'hard')).toBe(1.0);
    expect(towerMultiplier(0, 'master')).toBe(1.0);
  });

  it('matches canonical per-step factor on easy (4 cols / 3 safe → 4/3 × 0.99 at level 1)', () => {
    // 0.99 × (4/3) = 1.32
    expect(towerMultiplier(1, 'easy')).toBeCloseTo(0.99 * (4 / 3), 6);
  });

  it('matches canonical per-step factor on medium (3 cols / 2 safe)', () => {
    expect(towerMultiplier(1, 'medium')).toBeCloseTo(0.99 * (3 / 2), 6);
  });

  it('matches canonical per-step factor on hard (2 cols / 1 safe → 2×)', () => {
    expect(towerMultiplier(1, 'hard')).toBeCloseTo(0.99 * 2, 6);
  });

  it('matches canonical per-step factor on master (3 cols / 1 safe → 3×)', () => {
    expect(towerMultiplier(1, 'master')).toBeCloseTo(0.99 * 3, 6);
  });

  it('caps match expected values within ~1% (Stake reference)', () => {
    // Easy:   0.99 × (4/3)^8 ≈ 9.91
    expect(towerMaxMultiplier('easy')).toBeCloseTo(0.99 * Math.pow(4 / 3, 8), 4);
    // Medium: 0.99 × (3/2)^8 ≈ 25.36
    expect(towerMaxMultiplier('medium')).toBeCloseTo(0.99 * Math.pow(3 / 2, 8), 4);
    // Hard:   0.99 × 2^8     = 253.44
    expect(towerMaxMultiplier('hard')).toBeCloseTo(0.99 * 256, 4);
    // Master: 0.99 × 3^8     = 6495.39
    expect(towerMaxMultiplier('master')).toBeCloseTo(0.99 * Math.pow(3, 8), 4);
  });

  it('is strictly monotonically increasing in level for every difficulty', () => {
    for (const d of ['easy', 'medium', 'hard', 'master'] as const) {
      let prev = 0;
      const { rows } = TOWER_DIFFICULTY_CONFIG[d];
      for (let level = 0; level <= rows; level++) {
        const m = towerMultiplier(level, d);
        expect(m).toBeGreaterThan(prev);
        prev = m;
      }
    }
  });

  it('RTP per step equals HOUSE_EDGE (multiplier × P(safe at that step))', () => {
    // For any difficulty d with cfg (cols c, mines m): a single safe step pays
    // (c / (c - m)) × HOUSE_EDGE relative to the previous level, while the
    // probability of *being* safe at that step is (c - m) / c. Their product:
    //   ((c - m) / c) × (c / (c - m)) × HOUSE_EDGE = HOUSE_EDGE.
    for (const d of ['easy', 'medium', 'hard', 'master'] as const) {
      const { cols, minesPerRow } = TOWER_DIFFICULTY_CONFIG[d];
      const pSafe = (cols - minesPerRow) / cols;
      const step = towerMultiplier(1, d) / towerMultiplier(0, d);
      expect(step * pSafe).toBeCloseTo(TOWER_HOUSE_EDGE, 6);
    }
  });

  it('throws on out-of-range level', () => {
    expect(() => towerMultiplier(-1, 'easy')).toThrow(/level/);
    expect(() => towerMultiplier(1.5, 'easy')).toThrow(/level/);
    expect(() => towerMultiplier(TOWER_ROWS + 1, 'easy')).toThrow(/level/);
  });

  it('throws on unknown difficulty', () => {
    // @ts-expect-error — runtime guard
    expect(() => towerMultiplier(1, 'extreme')).toThrow();
  });
});

describe('towerMultiplierTable', () => {
  it('returns rows+1 entries (level 0 .. rows inclusive)', () => {
    for (const d of ['easy', 'medium', 'hard', 'master'] as const) {
      const table = towerMultiplierTable(d);
      expect(table).toHaveLength(TOWER_DIFFICULTY_CONFIG[d].rows + 1);
      expect(table[0]).toBe(1.0);
    }
  });

  it('matches per-level towerMultiplier calls', () => {
    const table = towerMultiplierTable('hard');
    for (let i = 0; i < table.length; i++) {
      expect(table[i]).toBeCloseTo(towerMultiplier(i, 'hard'), 6);
    }
  });
});

describe('floorMultiplier', () => {
  it('truncates to 2 decimal places, never rounds up', () => {
    expect(floorMultiplier(1.234)).toBe(1.23);
    expect(floorMultiplier(1.999)).toBe(1.99);
    expect(floorMultiplier(2.0)).toBe(2.0);
  });
});
