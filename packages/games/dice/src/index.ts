export type { DiceDirection, DiceInput, DiceResult } from './types';
export {
  DICE_DEFAULT_DIRECTION,
  DICE_DEFAULT_GUESS,
  DICE_DEFAULT_TARGET,
  DICE_GUESS_MAX,
  DICE_GUESS_MIN,
  DICE_HOUSE_EDGE_PCT,
  DICE_TARGET_MAX,
  DICE_TARGET_MIN,
} from './types';
export { diceRoll, diceRollDisplay } from './mapper';
export { diceMultiplier, floorMultiplier, isValidGuess, winChance } from './multiplier';
export { DiceEngine, type DiceEngineConfig } from './engine';
export const gameType = 'dice';
