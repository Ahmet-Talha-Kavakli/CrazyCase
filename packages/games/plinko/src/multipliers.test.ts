import { describe, expect, it } from 'vitest';
import {
  PLINKO_MULTIPLIERS,
  PLINKO_RISK_VALUES,
  PLINKO_ROWS_VALUES,
  plinkoBucketPMF,
  plinkoExpectedRTP,
  plinkoMultiplier,
  plinkoTier,
} from './multipliers';
import type { PlinkoRisk, PlinkoRows } from './types';

describe('PLINKO_MULTIPLIERS table shape', () => {
  it('has 9 entries: 3 row counts × 3 risk levels', () => {
    expect(PLINKO_ROWS_VALUES).toEqual([8, 12, 16]);
    expect(PLINKO_RISK_VALUES).toEqual(['low', 'medium', 'high']);
  });

  it('each (rows, risk) table has length rows + 1', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      for (const risk of PLINKO_RISK_VALUES) {
        const table = PLINKO_MULTIPLIERS[rows][risk];
        expect(table).toHaveLength(rows + 1);
      }
    }
  });

  it('every multiplier is non-negative and finite', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      for (const risk of PLINKO_RISK_VALUES) {
        for (const m of PLINKO_MULTIPLIERS[rows][risk]) {
          expect(Number.isFinite(m)).toBe(true);
          expect(m).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('every (rows, risk) table is symmetric: table[k] === table[rows - k]', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      for (const risk of PLINKO_RISK_VALUES) {
        const table = PLINKO_MULTIPLIERS[rows][risk];
        for (let k = 0; k <= rows; k++) {
          expect(table[k]).toBe(table[rows - k]);
        }
      }
    }
  });

  it('edges are local maxima (edge >= adjacent inner bucket)', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      for (const risk of PLINKO_RISK_VALUES) {
        const t = PLINKO_MULTIPLIERS[rows][risk];
        expect(t[0]).toBeGreaterThanOrEqual(t[1] as number);
        expect(t[rows]).toBeGreaterThanOrEqual(t[rows - 1] as number);
      }
    }
  });

  it('high risk pays out more at the edges than low risk (same rows)', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      const low = PLINKO_MULTIPLIERS[rows].low[0] as number;
      const high = PLINKO_MULTIPLIERS[rows].high[0] as number;
      expect(high).toBeGreaterThan(low);
    }
  });
});

describe('plinkoBucketPMF', () => {
  it('sums to 1 within float epsilon', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      const pmf = plinkoBucketPMF(rows);
      const sum = pmf.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1.0, 10);
    }
  });

  it('is symmetric', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      const pmf = plinkoBucketPMF(rows);
      for (let k = 0; k <= rows; k++) {
        expect(pmf[k]).toBeCloseTo(pmf[rows - k] as number, 10);
      }
    }
  });

  it('matches the closed-form C(rows, k) / 2^rows for rows=8', () => {
    const pmf = plinkoBucketPMF(8);
    const expected = [1, 8, 28, 56, 70, 56, 28, 8, 1].map((c) => c / 256);
    for (let k = 0; k <= 8; k++) {
      expect(pmf[k]).toBeCloseTo(expected[k] as number, 10);
    }
  });
});

describe('plinkoExpectedRTP', () => {
  // Stake's published Plinko tables target ~99% RTP. Allow a window for the
  // slight rounding of the published two-decimal multipliers.
  it.each([
    [8, 'low'],
    [8, 'medium'],
    [8, 'high'],
    [12, 'low'],
    [12, 'medium'],
    [12, 'high'],
    [16, 'low'],
    [16, 'medium'],
    [16, 'high'],
  ] as Array<[PlinkoRows, PlinkoRisk]>)('RTP for (rows=%s, risk=%s) is in [0.92, 1.05]', (rows, risk) => {
    const rtp = plinkoExpectedRTP(rows, risk);
    expect(rtp).toBeGreaterThan(0.92);
    expect(rtp).toBeLessThan(1.05);
  });
});

describe('plinkoMultiplier', () => {
  it('returns the same value as a direct table lookup', () => {
    for (const rows of PLINKO_ROWS_VALUES) {
      for (const risk of PLINKO_RISK_VALUES) {
        const table = PLINKO_MULTIPLIERS[rows][risk];
        for (let k = 0; k <= rows; k++) {
          expect(plinkoMultiplier(rows, risk, k)).toBe(table[k]);
        }
      }
    }
  });

  it('throws on out-of-range bucket', () => {
    expect(() => plinkoMultiplier(8, 'low', -1)).toThrow(/bucketIndex/);
    expect(() => plinkoMultiplier(8, 'low', 9)).toThrow(/bucketIndex/);
    expect(() => plinkoMultiplier(8, 'low', 1.5)).toThrow(/bucketIndex/);
  });

  it('throws on unknown rows or risk', () => {
    expect(() => plinkoMultiplier(7 as PlinkoRows, 'low', 0)).toThrow(/rows/);
    expect(() => plinkoMultiplier(8, 'extreme' as PlinkoRisk, 0)).toThrow(/risk/);
  });
});

describe('plinkoTier', () => {
  it('assigns the documented colour bands', () => {
    expect(plinkoTier(0.2)).toBe('red');
    expect(plinkoTier(0.49)).toBe('red');
    expect(plinkoTier(0.5)).toBe('orange');
    expect(plinkoTier(0.99)).toBe('orange');
    expect(plinkoTier(1.0)).toBe('yellow');
    expect(plinkoTier(1.99)).toBe('yellow');
    expect(plinkoTier(2.0)).toBe('green');
    expect(plinkoTier(9.99)).toBe('green');
    expect(plinkoTier(10)).toBe('blue');
    expect(plinkoTier(1000)).toBe('blue');
  });
});
