/**
 * Tower multiplier — same formula structure as mines, simplified for a single
 * trap per row.
 *
 *   per-row fair      = width / (width - traps)
 *   per-row multiplier = HOUSE_EDGE × per-row fair
 *   after-k-rows       = (per-row multiplier)^k
 *
 * Examples (8 rows):
 *   easy   (4-tile, 1-trap): per-row = 0.99 × 4/3 ≈ 1.32×  → max ≈ 11.4×
 *   medium (3-tile, 1-trap): per-row = 0.99 × 3/2 ≈ 1.485× → max ≈ 23.6×
 *   hard   (2-tile, 1-trap): per-row = 0.99 × 2/1 = 1.98×  → max ≈ 234×
 */

import {
  TOWER_DIFFICULTY_CONFIG,
  TOWER_HEIGHT,
  TOWER_HOUSE_EDGE,
  type TowerDifficulty,
} from './types';

/** Multiplier applied per row of safe progress for the given difficulty. */
export function rowMultiplier(difficulty: TowerDifficulty): number {
  const cfg = TOWER_DIFFICULTY_CONFIG[difficulty];
  const safe = cfg.width - cfg.traps;
  if (safe <= 0) {
    throw new Error(`Invalid difficulty config: width=${cfg.width}, traps=${cfg.traps}`);
  }
  return TOWER_HOUSE_EDGE * (cfg.width / safe);
}

/** Cumulative multiplier after `safeRows` successful row clears. */
export function towerMultiplier(safeRows: number, difficulty: TowerDifficulty): number {
  if (!Number.isInteger(safeRows) || safeRows < 0) {
    throw new Error('towerMultiplier: safeRows must be a non-negative integer');
  }
  if (safeRows > TOWER_HEIGHT) {
    throw new Error(`towerMultiplier: safeRows cannot exceed ${TOWER_HEIGHT}`);
  }
  if (safeRows === 0) return 1.0;
  return Math.pow(rowMultiplier(difficulty), safeRows);
}

/** 2-dp floor — payout never overstates the displayed multiplier. */
export function floorMultiplier(m: number): number {
  return Math.floor(m * 100) / 100;
}

/** Max attainable multiplier (clearing all `TOWER_HEIGHT` rows). */
export function maxMultiplier(difficulty: TowerDifficulty): number {
  return floorMultiplier(towerMultiplier(TOWER_HEIGHT, difficulty));
}
