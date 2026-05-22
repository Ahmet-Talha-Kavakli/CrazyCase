import type { CC } from '@crazycase/core';

/**
 * Tower — the vertical Mines variant (Stake / Roobet style).
 *
 * The board is a vertical grid of `rows × cols`. Each row independently hides
 * `minesPerRow` mines among `cols` tiles (the rest are safe). The player starts
 * at the bottom row and ascends one row at a time, picking exactly one tile per
 * row. Hitting a safe tile advances them (and increases their multiplier);
 * hitting a mine busts the round.
 *
 * Like Mines, the engine is stateless: the layout is deterministic from the PF
 * seed material, and `computeOutcome` reconciles a finalised reveal sequence
 * against it.
 */

export type TowerDifficulty = 'easy' | 'medium' | 'hard' | 'master';

export interface TowerInput {
  /** Wager in CC. */
  betCC: CC;
  /** Difficulty key — selects rows/cols/minesPerRow via TOWER_DIFFICULTY_CONFIG. */
  difficulty: TowerDifficulty;
  /**
   * Ordered list of column indices the player picked, one per row from the
   * BOTTOM upward. May be partial (still climbing) or complete (top reached).
   * Each entry is in [0, cols). The engine walks the list against the layout
   * to determine the bust point or the final safe level.
   */
  revealOrder?: number[];
  /**
   * If `true`, the engine treats the run as a manual cashout *after* the
   * recorded `revealOrder` (paying out at the multiplier for that level). If
   * `false`/omitted the engine reads `revealOrder` literally — a mine hit
   * causes a bust, an all-safe sequence with no cashout pays 0.
   */
  cashedOut?: boolean;
}

export interface TowerResult {
  /**
   * Mine column indices per row, bottom row first. `layout[r]` is the sorted
   * list of column indices hiding mines on row `r`. Length = rows; inner length
   * = minesPerRow.
   */
  layout: number[][];
  /** The reveal sequence the player committed to (may include the bust pick). */
  revealed: number[];
  /** True if the player picked a mine column on some row. */
  busted: boolean;
  /** Cashout / final multiplier (1.00 at level 0 or on bust). */
  finalMultiplier: number;
  /** Payout in CC (0 on bust). */
  payoutCC: CC;
}
