import type { PlinkoRisk, PlinkoRows } from './types';

/**
 * Canonical Plinko multiplier tables. These are the published Stake / Roobet
 * values used industry-wide. Each row is symmetric (`table[i] === table[rows - i]`)
 * and has length `rows + 1` — one entry per bucket at the bottom of the board.
 *
 *   index 0     → far-left bucket    (edge — high multiplier)
 *   index rows  → far-right bucket   (edge — high multiplier)
 *   index rows/2 → center bucket     (most likely landing — low multiplier)
 *
 * RTP target: ~99% (1% house edge). Verified by `expectedRTP` in tests.
 *
 * Sources (cross-referenced):
 *   - stake.com/plinko (published multiplier panel)
 *   - rainbet, roobet, bcgame public verifiers (identical tables)
 *
 * Do not edit without re-validating RTP — these are load-bearing for fairness.
 */
export const PLINKO_MULTIPLIERS: Readonly<
  Record<PlinkoRows, Readonly<Record<PlinkoRisk, readonly number[]>>>
> = {
  8: {
    low:    [5.6, 2.1, 1.1, 1.0, 0.5, 1.0, 1.1, 2.1, 5.6],
    medium: [13,  3,   1.3, 0.7, 0.4, 0.7, 1.3, 3,   13 ],
    high:   [29,  4,   1.5, 0.3, 0.2, 0.3, 1.5, 4,   29 ],
  },
  12: {
    low:    [10,  3,   1.6, 1.4, 1.1, 1.0, 0.5, 1.0, 1.1, 1.4, 1.6, 3,   10 ],
    medium: [33,  11,  4,   2,   1.1, 0.6, 0.3, 0.6, 1.1, 2,   4,   11,  33 ],
    high:   [170, 24,  8.1, 2,   0.7, 0.2, 0.2, 0.2, 0.7, 2,   8.1, 24,  170],
  },
  16: {
    low:    [16,  9,   2,   1.4, 1.4, 1.2, 1.1, 1.0, 0.5, 1.0, 1.1, 1.2, 1.4, 1.4, 2,   9,   16 ],
    medium: [110, 41,  10,  5,   3,   1.5, 1.0, 0.5, 0.3, 0.5, 1.0, 1.5, 3,   5,   10,  41,  110],
    high:   [1000,130, 26,  9,   4,   2,   0.2, 0.2, 0.2, 0.2, 0.2, 2,   4,   9,   26,  130, 1000],
  },
};

export const PLINKO_ROWS_VALUES: readonly PlinkoRows[] = [8, 12, 16];
export const PLINKO_RISK_VALUES: readonly PlinkoRisk[] = ['low', 'medium', 'high'];

export const PLINKO_DEFAULT_ROWS: PlinkoRows = 16;
export const PLINKO_DEFAULT_RISK: PlinkoRisk = 'medium';

/**
 * Lookup helper with full validation. Throws on unknown rows/risk so engine
 * paths that pass user input via the table cannot silently return undefined.
 */
export function plinkoMultiplier(
  rows: PlinkoRows,
  risk: PlinkoRisk,
  bucketIndex: number,
): number {
  const row = PLINKO_MULTIPLIERS[rows];
  if (row === undefined) {
    throw new Error(`plinkoMultiplier: unsupported rows (${rows})`);
  }
  const table = row[risk];
  if (table === undefined) {
    throw new Error(`plinkoMultiplier: unsupported risk (${risk})`);
  }
  if (!Number.isInteger(bucketIndex) || bucketIndex < 0 || bucketIndex >= table.length) {
    throw new Error(`plinkoMultiplier: bucketIndex out of range (got ${bucketIndex})`);
  }
  return table[bucketIndex] as number;
}

/**
 * Probability mass function for a uniform-50/50 Galton board with `rows` levels.
 * P(bucket = k) = C(rows, k) / 2^rows.
 *
 * Exposed because the RTP test and the bucket-tier UI both need it.
 */
export function plinkoBucketPMF(rows: PlinkoRows): number[] {
  const pmf: number[] = new Array(rows + 1).fill(0);
  // Pascal-row form. Numerator: C(rows, k). Denominator: 2^rows.
  const denom = 2 ** rows;
  let c = 1; // C(rows, 0)
  pmf[0] = c / denom;
  for (let k = 1; k <= rows; k++) {
    c = (c * (rows - k + 1)) / k;
    pmf[k] = c / denom;
  }
  return pmf;
}

/**
 * Expected return-to-player (RTP) for a given configuration. Used by tests to
 * verify each table sits within an acceptable [0.95, 1.02] window — Stake's
 * published tables target ~0.99.
 */
export function plinkoExpectedRTP(rows: PlinkoRows, risk: PlinkoRisk): number {
  const table = PLINKO_MULTIPLIERS[rows][risk];
  const pmf = plinkoBucketPMF(rows);
  let ev = 0;
  for (let k = 0; k <= rows; k++) {
    ev += (table[k] as number) * (pmf[k] as number);
  }
  return ev;
}

/**
 * UI-color tier for a multiplier. Identical thresholds across all row/risk
 * configs so the colour grammar is consistent on the board and history strip.
 *
 *   red    : <  0.5×   (heavy loss)
 *   orange : <  1.0×   (sub-stake)
 *   yellow : <  2.0×   (small win)
 *   green  : <  10×    (solid win)
 *   blue   : >= 10×    (jackpot edge)
 */
export type PlinkoTier = 'red' | 'orange' | 'yellow' | 'green' | 'blue';

export function plinkoTier(multiplier: number): PlinkoTier {
  if (multiplier < 0.5) return 'red';
  if (multiplier < 1) return 'orange';
  if (multiplier < 2) return 'yellow';
  if (multiplier < 10) return 'green';
  return 'blue';
}
