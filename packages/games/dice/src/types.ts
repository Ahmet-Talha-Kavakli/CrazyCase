import type { CC } from '@crazycase/core';

/**
 * Dice (Hi-Lo) is single-player and on-demand. The player picks a target T (with
 * two-decimal precision, in the range [2.00, 98.00]) and a direction:
 *
 *   - "under" — player wins if the roll < T. Win probability = T / 100.
 *   - "over"  — player wins if the roll > T. Win probability = (100 - T) / 100.
 *
 * The roll itself is a uniform float in [0, 100) with two-decimal display
 * precision; full-precision math (six fractional decimals) is used internally
 * so the boundary comparison is unambiguous (the displayed value never lies).
 *
 * Multiplier = 99 / probability% — a 1% house edge baked in, identical to
 * Stake / Roobet / CSGOEmpire's standard. (Stake quotes "1× = 99% return" for
 * the 50/50 roll; that's exactly the same edge.)
 *
 * The engine is *stateless*: it takes a DiceInput plus a PF seed bundle and
 * emits a deterministic DiceResult. There are no in-flight reveals — a Dice
 * round is computed in one shot.
 */
export type DiceDirection = 'under' | 'over';

export interface DiceInput {
  /** Wager in CC. */
  betCC: CC;
  /**
   * Target threshold, expressed in the same [0, 100) units as the roll. Two
   * decimal precision. Must satisfy {@link DICE_MIN_TARGET} ≤ target ≤
   * {@link DICE_MAX_TARGET} for the chosen direction (see engine validation).
   */
  target: number;
  /** Either "under" (win if roll < target) or "over" (win if roll > target). */
  direction: DiceDirection;
}

export interface DiceResult {
  /** Uniform float in [0, 100). Displayed at two decimals but stored at full precision. */
  roll: number;
  /** Whether the player's pick won. */
  won: boolean;
  /** The contract multiplier for the picked (target, direction). 1.00 on loss for payout math. */
  multiplier: number;
  /** Win probability in the [0, 1] range (matches the displayed % when ×100). */
  probability: number;
  /** Payout in CC. 0 on loss; bet × multiplier (truncated to integer CC) on win. */
  payoutCC: CC;
}
