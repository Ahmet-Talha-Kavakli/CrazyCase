import type { TowerDifficulty } from './types';

/**
 * Tower board configuration per difficulty. All difficulties share an 8-row
 * tower; what changes is the column count and how many of those columns hide
 * mines on each row.
 *
 *   Easy   — 4 cols, 1 mine per row (3 safe)  → low risk,  ~8.2× max
 *   Medium — 3 cols, 1 mine per row (2 safe)  → mid risk,  ~28×  max
 *   Hard   — 2 cols, 1 mine per row (1 safe)  → high risk, ~244× max
 *   Master — 3 cols, 2 mines per row (1 safe) → top risk,  ~947× max
 *
 * (Caps above are with a 1% house edge — see `multiplier.ts`.)
 *
 * Invariants enforced by callers:
 *   - rows ≥ 1
 *   - cols ≥ 2
 *   - 1 ≤ minesPerRow ≤ cols - 1   (at least one safe tile per row)
 */

export interface TowerDifficultyConfig {
  rows: number;
  cols: number;
  minesPerRow: number;
}

export const TOWER_ROWS = 8;

export const TOWER_DIFFICULTY_CONFIG: Readonly<Record<TowerDifficulty, TowerDifficultyConfig>> = {
  easy:   { rows: TOWER_ROWS, cols: 4, minesPerRow: 1 },
  medium: { rows: TOWER_ROWS, cols: 3, minesPerRow: 1 },
  hard:   { rows: TOWER_ROWS, cols: 2, minesPerRow: 1 },
  master: { rows: TOWER_ROWS, cols: 3, minesPerRow: 2 },
};

export const TOWER_DIFFICULTIES: readonly TowerDifficulty[] = [
  'easy',
  'medium',
  'hard',
  'master',
];

export function getTowerConfig(difficulty: TowerDifficulty): TowerDifficultyConfig {
  const cfg = TOWER_DIFFICULTY_CONFIG[difficulty];
  if (cfg === undefined) {
    throw new Error(`getTowerConfig: unknown difficulty "${String(difficulty)}"`);
  }
  return cfg;
}

export function isTowerDifficulty(v: unknown): v is TowerDifficulty {
  return typeof v === 'string' && v in TOWER_DIFFICULTY_CONFIG;
}
