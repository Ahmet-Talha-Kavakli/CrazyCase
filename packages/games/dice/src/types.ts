import type { CC } from './deps';

/**
 * Classic 6-sided dice — single number guess.
 *
 * The server rolls a uniform integer in [1, 6]. The player picks a `guess`
 * (1..6). The bet wins when roll === guess.
 *
 *   winChance = 1/6 ≈ 16.6667%
 *   multiplier = 6 * (1 - HOUSE_EDGE/100)
 *
 * With a 5% house edge (memory: project-wide standard):
 *   multiplier = 6 * 0.95 = 5.7
 */

/** Legacy alias preserved so old imports still compile. */
export type DiceDirection = 'over' | 'under';

/** House edge percentage. Memory rule: 5% across all games. */
export const DICE_HOUSE_EDGE_PCT = 5;

/** Valid guesses are integers 1..6. */
export const DICE_GUESS_MIN = 1;
export const DICE_GUESS_MAX = 6;

/** Default guess the page opens on. */
export const DICE_DEFAULT_GUESS = 6;

/** Legacy constants kept for back-compat. Engine no longer uses them. */
export const DICE_TARGET_MIN = 1;
export const DICE_TARGET_MAX = 6;
export const DICE_DEFAULT_TARGET = 6;
export const DICE_DEFAULT_DIRECTION: DiceDirection = 'over';

export interface DiceInput {
  betCC: CC;
  /** Integer guess in [1, 6]. */
  guess: number;
}

export interface DiceResult {
  /** Rolled integer in [1, 6]. */
  roll: number;
  guess: number;
  won: boolean;
  winChance: number;
  multiplier: number;
  payoutCC: CC;
}
