/**
 * 6-sided dice odds.
 *
 *   winChance = 100/6 ≈ 16.6667 % (always — guess is a single integer)
 *   multiplier = 6 * (1 - HOUSE_EDGE_PCT/100)  → 5.7 with 5% edge
 */

import {
  DICE_GUESS_MAX,
  DICE_GUESS_MIN,
  DICE_HOUSE_EDGE_PCT,
  type DiceDirection,
} from './types';

/** Win chance in percent (always 100/6 for a single-number guess). */
export function winChance(_guess?: number, _direction?: DiceDirection): number {
  return 100 / 6;
}

/** Payout multiplier. Constant for single-number guess. */
export function diceMultiplier(_guess?: number, _direction?: DiceDirection): number {
  return 6 * (1 - DICE_HOUSE_EDGE_PCT / 100);
}

/** Floor multiplier to 4dp so the engine pays the exact stored value. */
export function floorMultiplier(m: number): number {
  return Math.floor(m * 10_000) / 10_000;
}

/** Convenience: is a guess in the valid range? */
export function isValidGuess(g: number): boolean {
  return Number.isInteger(g) && g >= DICE_GUESS_MIN && g <= DICE_GUESS_MAX;
}
