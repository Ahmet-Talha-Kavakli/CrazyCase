import type { CC } from '@crazycase/core';

/**
 * Mines is single-player. The layout (which tiles hide mines) is deterministic
 * from the PF seed at the moment the round is opened. The reveal order is the
 * client's choice — but every reveal is verified against the precomputed layout.
 *
 * The engine consumes a *finalised* round (player has either busted on a mine
 * or chosen to cash out) and produces the canonical Outcome.
 */
export interface MinesInput {
  /** Wager in CC. */
  betCC: CC;
  /** Number of mines hidden in the 5x5 grid. 1 ≤ mineCount ≤ 24. */
  mineCount: number;
  /**
   * Ordered list of tile indices (0..24) the player chose to reveal, in the order
   * they chose them. Must be unique. The engine walks this list to determine
   * whether the round busted and, if not, how many safe reveals were achieved.
   */
  revealOrder?: number[];
  /**
   * If `true`, the engine treats the run as a manual cashout *after* `revealOrder`
   * (paying out at the multiplier for that safe count). If `false` or omitted,
   * the engine reads `revealOrder` literally — a mine inside causes a bust, an
   * all-safe sequence with no cashout pays 0.
   */
  cashedOut?: boolean;
}

export interface MinesResult {
  /** Tile indices (0..24) that contained mines for this round. Length = mineCount. */
  mines: number[];
  /** The reveal sequence the player committed to (may include the bust tile). */
  revealed: number[];
  /** True if the player clicked a mine tile. */
  busted: boolean;
  /** Cashout / final multiplier (1.00 if 0 safe reveals or busted). */
  finalMultiplier: number;
  /** Payout in CC (0 on bust). */
  payoutCC: CC;
}
