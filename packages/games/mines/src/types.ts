import type { CC } from './deps';

/**
 * Supported grid sizes (n×n). Mines historically uses 5×5, but we expose three
 * tile counts so the player can pick their tempo: smaller grids resolve
 * faster, larger grids hold longer streaks.
 */
export const MINES_GRID_SIZES = [3, 5, 7] as const;
export type MinesGridSize = (typeof MINES_GRID_SIZES)[number];

/** Default grid the page opens on. */
export const MINES_DEFAULT_GRID_SIZE: MinesGridSize = 5;

/** At least one mine — otherwise the round is risk-free. */
export const MINES_MIN_MINES = 1;
/** 0.99 → 1% house edge applied to the base fair multiplier. */
export const MINES_HOUSE_EDGE = 0.99;
/** Default mine count when the user opens the game (matches Stake's default). */
export const MINES_DEFAULT_MINES = 3;

/** Total tile count for a grid size. */
export function tileCount(gridSize: MinesGridSize): number {
  return gridSize * gridSize;
}

/** Max mines a grid can host — at least one safe tile must remain. */
export function maxMinesFor(gridSize: MinesGridSize): number {
  return tileCount(gridSize) - 1;
}

export interface MinesInput {
  /** Wager in CC. */
  betCC: CC;
  /** Grid dimension (n×n). One of `MINES_GRID_SIZES`. */
  gridSize: MinesGridSize;
  /** Number of hidden mines in the round (1..n²-1). */
  mineCount: number;
  /**
   * Ordered list of tile indices the player chose to reveal, in click order.
   * The engine walks this list, stopping at the first mine if any.
   */
  revealOrder?: number[];
  /** True if the player pressed Cashout. */
  cashedOut?: boolean;
}

export interface MinesResult {
  mines: number[];
  revealed: number[];
  busted: boolean;
  finalMultiplier: number;
  payoutCC: CC;
}
