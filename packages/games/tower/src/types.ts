import type { CC } from './deps';

/**
 * Classic vertical tower. Each row has `width` tiles, exactly one of which is
 * a trap. Player walks bottom → top, one row per step. Hitting the trap ends
 * the round with payout 0. Cashing out locks the current cumulative multiplier.
 *
 * Three difficulties — same row count, different row width:
 *   easy   → 4 tiles per row, 1 trap  (chance 3/4 per row)
 *   medium → 3 tiles per row, 1 trap  (chance 2/3 per row)
 *   hard   → 2 tiles per row, 1 trap  (chance 1/2 per row)
 */
export type TowerDifficulty = 'easy' | 'medium' | 'hard';

export const TOWER_DIFFICULTIES: readonly TowerDifficulty[] = ['easy', 'medium', 'hard'] as const;

export interface TowerDifficultyConfig {
  /** Tiles per row (the player picks one). */
  width: number;
  /** Traps per row. Always 1 in the classic format. */
  traps: number;
}

export const TOWER_DIFFICULTY_CONFIG: Record<TowerDifficulty, TowerDifficultyConfig> = {
  easy: { width: 4, traps: 1 },
  medium: { width: 3, traps: 1 },
  hard: { width: 2, traps: 1 },
};

/** Number of rows in the tower. Same for every difficulty. */
export const TOWER_HEIGHT = 8;

/** 0.99 → 1% house edge applied to each row's fair multiplier. */
export const TOWER_HOUSE_EDGE = 0.99;

export const TOWER_DEFAULT_DIFFICULTY: TowerDifficulty = 'medium';

export interface TowerInput {
  betCC: CC;
  difficulty: TowerDifficulty;
  /**
   * Per-row picks in ascending row order (0 = bottom). Index inside [0..width).
   * Engine walks the list, stops at the first trap if any.
   */
  picks?: number[];
  /** True if the player pressed Cashout. */
  cashedOut?: boolean;
}

export interface TowerResult {
  /** Trap column for each row, length = TOWER_HEIGHT. */
  traps: number[];
  /** Picks the player made before settling, length 0..TOWER_HEIGHT. */
  picks: number[];
  /** True if a pick landed on a trap. */
  busted: boolean;
  /** Floored multiplier applied to the payout (0 if busted). */
  finalMultiplier: number;
  /** Payout in CC. */
  payoutCC: CC;
}
