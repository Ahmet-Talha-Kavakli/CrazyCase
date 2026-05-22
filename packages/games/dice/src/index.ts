// Dice (Hi-Lo) game engine. Implements GameEngine<TInput, TResult> from
// @crazycase/core. PF mappers are exported so the verifier can reproduce roll
// computation byte-for-byte from the revealed server seed.
export type { DiceDirection, DiceInput, DiceResult } from './types';
export {
  diceRoll,
  diceMultiplier,
  diceProbability,
  diceIsWin,
  floorMultiplier,
  roundTarget,
  DICE_HOUSE_EDGE,
  DICE_MIN_TARGET,
  DICE_MAX_TARGET,
  DICE_RANGE,
  DICE_DISPLAY_DECIMALS,
} from './mapper';
export { DiceEngine, type DiceEngineConfig } from './engine';
export const gameType = 'dice';
