/**
 * Canonical Mines multiplier formula — Stake / Roobet / CSGOEmpire compatible.
 *
 *   multiplier(k, m) = HOUSE_EDGE × C(25, k) / C(25 - m, k)
 *
 * Where:
 *   k = number of safe tiles revealed
 *   m = number of mines hidden in the grid
 *   C(n, k) = n choose k
 *   HOUSE_EDGE = 0.99 (1% edge — industry standard)
 *
 * Iterative form (numerically safer for large k):
 *
 *   multiplier(k, m) = HOUSE_EDGE × Π_{i=0..k-1} ( (25 - i) / (25 - m - i) )
 *
 * Properties:
 *   - multiplier(0, m) = HOUSE_EDGE (we never display "<1×" — we floor to 1.00
 *     for k = 0 since "no safe reveal" means the round hasn't started yet)
 *   - multiplier(25 - m, m) is the maximum payout for the configuration
 *     (every non-mine tile cleared).
 *   - strictly increasing in k for fixed m ≥ 1.
 *   - strictly increasing in m for fixed k ∈ [1, 25 - m].
 *
 * Returns the *raw* multiplier (floating point). Callers should round / truncate
 * for display; engine payout math truncates to integer CC via bigint.
 */

const HOUSE_EDGE = 0.99;
const GRID_SIZE = 25;
const MIN_MINES = 1;
const MAX_MINES = 24;

export function minesMultiplier(safeCount: number, mineCount: number): number {
  if (!Number.isInteger(safeCount) || safeCount < 0) {
    throw new Error(`minesMultiplier: safeCount must be a non-negative integer (got ${safeCount})`);
  }
  if (!Number.isInteger(mineCount) || mineCount < MIN_MINES || mineCount > MAX_MINES) {
    throw new Error(`minesMultiplier: mineCount must be in [${MIN_MINES}, ${MAX_MINES}] (got ${mineCount})`);
  }
  if (safeCount > GRID_SIZE - mineCount) {
    throw new Error(
      `minesMultiplier: safeCount (${safeCount}) cannot exceed safe tiles (${GRID_SIZE - mineCount})`,
    );
  }

  if (safeCount === 0) return 1.0;

  let m = HOUSE_EDGE;
  for (let i = 0; i < safeCount; i++) {
    m *= (GRID_SIZE - i) / (GRID_SIZE - mineCount - i);
  }
  // Display rounding (2dp) is the responsibility of the UI; we return full precision.
  return m;
}

/**
 * Round a multiplier to two decimals, floor — same convention as crash, ensures
 * the displayed value never overstates the payout.
 */
export function floorMultiplier(m: number): number {
  return Math.floor(m * 100) / 100;
}

/**
 * Max safe reveals for a given mine count.
 */
export function maxSafeReveals(mineCount: number): number {
  return GRID_SIZE - mineCount;
}

export const MINES_HOUSE_EDGE = HOUSE_EDGE;
export const MINES_GRID_SIZE = GRID_SIZE;
export const MINES_MIN_MINES = MIN_MINES;
export const MINES_MAX_MINES = MAX_MINES;
