import type { CC } from '@crazycase/core';

/**
 * Wheel of Fortune colour groups. Mirrors the canonical CS gambling site
 * layout — yellow is most common (low multiplier), red mid, blue rare and
 * gold the jackpot tier.
 */
export type WheelColor = 'yellow' | 'red' | 'blue' | 'gold';

/**
 * A single colour wager inside a round. Players may stack multiple bets on
 * different colours in the same round — see WheelInput.bets.
 */
export interface WheelBet {
  color: WheelColor;
  amountCC: CC;
}

/**
 * Engine input for a single player's contribution to a round. Multiple bets
 * are allowed but each colour may only appear once (the orchestration layer
 * is responsible for merging duplicates before calling computeOutcome).
 */
export interface WheelInput {
  bets: WheelBet[];
}

/**
 * Outcome of a wheel round.
 *
 * - `winningSegment` is the 0..29 index into WHEEL_SEGMENTS.
 * - `winningColor` is the colour at that segment.
 * - `totalPayout` is the sum of payouts across the player's winning bets
 *   (excluding the staked amount for losing bets — they're a total loss).
 */
export interface WheelResult {
  winningSegment: number;
  winningColor: WheelColor;
  totalPayout: CC;
}

/**
 * Payout multipliers. The expected return for a uniform bet on each colour:
 *   yellow: 18/30 × 2 = 1.20× (≈ -20% EV)
 *   red:     8/30 × 5 = 1.333× (≈ -33% EV)
 *   blue:    3/30 × 10 = 1.00× (≈ -50% EV, but rare highs)
 *   gold:    1/30 × 50 = 1.667× (≈ -67% EV, jackpot tier)
 * Tuned to match the canonical Stake / CSGOEmpire wheel layout.
 */
export const WHEEL_PAYOUT: Record<WheelColor, number> = {
  yellow: 2,
  red: 5,
  blue: 10,
  gold: 50,
};
