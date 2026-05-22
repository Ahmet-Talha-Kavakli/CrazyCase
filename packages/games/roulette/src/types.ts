import type { CC } from '@crazycase/core';

/**
 * The three colours a CS:GO roulette wheel can land on. The wheel has 15
 * slots: 1 green and 14 split evenly between red and black.
 */
export type RouletteColor = 'red' | 'black' | 'green';

/**
 * A single colour wager inside a round. Players may stack multiple bets on
 * different colours in the same round — see RouletteInput.bets.
 */
export interface RouletteBet {
  color: RouletteColor;
  amountCC: CC;
}

/**
 * Engine input for a single player's contribution to a round. Multiple bets
 * are allowed but each colour may only appear once (the orchestration layer
 * is responsible for merging duplicates before calling computeOutcome).
 */
export interface RouletteInput {
  bets: RouletteBet[];
}

/**
 * Outcome of a roulette round.
 *
 * - `winningSlot` is the 0..14 index into WHEEL_ORDER.
 * - `winningColor` is the colour at that slot.
 * - `totalPayout` is the sum of payouts across the player's winning bets
 *   (excluding the staked amount for losing bets — they're a total loss).
 */
export interface RouletteResult {
  winningSlot: number;
  winningColor: RouletteColor;
  totalPayout: CC;
}

/**
 * Payout multipliers. Red and black pay 2× (true odds 15/7 ≈ 2.142×) and
 * green pays 14× (true odds 15). These leave a small house edge — about 2.7%
 * for red/black and ~6.7% for green — consistent with industry standard.
 */
export const PAYOUT_MULTIPLIER: Record<RouletteColor, number> = {
  red: 2,
  black: 2,
  green: 14,
};
