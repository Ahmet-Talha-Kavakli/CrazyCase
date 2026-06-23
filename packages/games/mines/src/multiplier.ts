/**
 * Mines multiplier — generalized to arbitrary n×n grids.
 *
 *   multiplier(k, m, T) = HOUSE_EDGE × C(T, k) / C(T - m, k)
 *
 * Where:
 *   T = tile count (gridSize × gridSize)
 *   k = number of safe tiles revealed
 *   m = number of mines hidden
 *
 * Iterative form:
 *   multiplier(k, m, T) = HOUSE_EDGE × Π_{i=0..k-1} ( (T - i) / (T - m - i) )
 *
 * Example (5×5, mineCount = 3):
 *   k=0 → 1.00× ; k=1 → 0.99 × 25/22 ≈ 1.125× ; k=22 → max ≈ 2255×
 */

import { MINES_HOUSE_EDGE, type MinesGridSize, maxMinesFor, tileCount } from './types';

export function minesMultiplier(
  safeCount: number,
  mineCount: number,
  gridSize: MinesGridSize,
): number {
  if (!Number.isInteger(safeCount) || safeCount < 0) {
    throw new Error('minesMultiplier: safeCount must be a non-negative integer');
  }
  const T = tileCount(gridSize);
  const maxMines = maxMinesFor(gridSize);
  if (!Number.isInteger(mineCount) || mineCount < 1 || mineCount > maxMines) {
    throw new Error(`minesMultiplier: mineCount must be in [1, ${maxMines}] for ${gridSize}×${gridSize}`);
  }
  if (safeCount > T - mineCount) {
    throw new Error(
      `minesMultiplier: safeCount cannot exceed ${T - mineCount} with ${mineCount} mines on ${gridSize}×${gridSize}`,
    );
  }
  if (safeCount === 0) return 1.0;

  let m = MINES_HOUSE_EDGE;
  for (let i = 0; i < safeCount; i++) {
    m *= (T - i) / (T - mineCount - i);
  }
  return m;
}

export function floorMultiplier(m: number): number {
  return Math.floor(m * 100) / 100;
}

export function maxSafeReveals(mineCount: number, gridSize: MinesGridSize): number {
  return tileCount(gridSize) - mineCount;
}

export function maxMultiplier(mineCount: number, gridSize: MinesGridSize): number {
  return floorMultiplier(minesMultiplier(maxSafeReveals(mineCount, gridSize), mineCount, gridSize));
}
