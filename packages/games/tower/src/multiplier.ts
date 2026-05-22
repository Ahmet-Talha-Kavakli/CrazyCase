import { getTowerConfig } from './config';
import type { TowerDifficulty } from './types';

/**
 * Canonical Tower multiplier formula — Stake / Roobet compatible.
 *
 *   multiplier(level, d) = HOUSE_EDGE × ( cols / (cols - minesPerRow) ) ^ level
 *
 * Where:
 *   level       = number of safe rows the player has cleared
 *                 (0 ≤ level ≤ rows; level 0 = "round just started")
 *   cols        = columns per row for difficulty `d`
 *   minesPerRow = mines per row for difficulty `d`
 *   HOUSE_EDGE  = 0.99 (1% edge — industry standard)
 *
 * Properties:
 *   - multiplier(0, d) = 1.0 (we never display "<1×" at the starting line —
 *     the geometric factor only applies once the player has cleared a row).
 *   - multiplier(rows, d) is the cap (every row cleared).
 *   - Strictly increasing in `level` for any non-trivial difficulty.
 *
 * Iterative form is used for numerical stability across runtimes (avoids the
 * floating-point drift of Math.pow on tiny non-integer bases).
 *
 * Returns the *raw* multiplier (float). UI floors to 2dp via `floorMultiplier`.
 */

const HOUSE_EDGE = 0.99;

export const TOWER_HOUSE_EDGE = HOUSE_EDGE;

export function towerMultiplier(level: number, difficulty: TowerDifficulty): number {
  if (!Number.isInteger(level) || level < 0) {
    throw new Error(`towerMultiplier: level must be a non-negative integer (got ${level})`);
  }
  const { rows, cols, minesPerRow } = getTowerConfig(difficulty);
  if (level > rows) {
    throw new Error(`towerMultiplier: level (${level}) cannot exceed rows (${rows})`);
  }
  if (level === 0) return 1.0;

  const stepFactor = cols / (cols - minesPerRow);
  let m = HOUSE_EDGE;
  for (let i = 0; i < level; i++) m *= stepFactor;
  return m;
}

/**
 * Per-difficulty multiplier table: index `i` is the multiplier on reaching
 * level `i` (level 0 → 1.0, level rows → cap). Convenience for UI rendering
 * (one allocation, all levels precomputed).
 */
export function towerMultiplierTable(difficulty: TowerDifficulty): number[] {
  const { rows } = getTowerConfig(difficulty);
  const table = new Array<number>(rows + 1);
  for (let i = 0; i <= rows; i++) table[i] = towerMultiplier(i, difficulty);
  return table;
}

/**
 * Max multiplier (top of the tower).
 */
export function towerMaxMultiplier(difficulty: TowerDifficulty): number {
  const { rows } = getTowerConfig(difficulty);
  return towerMultiplier(rows, difficulty);
}

/**
 * Round a multiplier to two decimals, floor — matches mines/crash convention,
 * ensures the displayed value never overstates the payout.
 */
export function floorMultiplier(m: number): number {
  return Math.floor(m * 100) / 100;
}
