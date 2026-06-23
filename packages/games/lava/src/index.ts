export type { LavaInput, LavaTurnResult, LavaLayout, LavaPick } from './types';
export {
  BOARD_SIZE,
  MIN_LAVA,
  MAX_LAVA,
  HOUSE_EDGE,
  STREAK_BONUS_PER_TURN,
} from './types';
export {
  lavaLayoutFromHex,
  turnMultiplier,
  cumulativeMultiplier,
  possibleWinCC,
} from './mapper';
export { LavaEngine, type LavaEngineConfig } from './engine';
export const gameType = 'lava';
