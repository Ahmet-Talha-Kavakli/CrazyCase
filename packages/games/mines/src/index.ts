export type { MinesInput, MinesResult } from './types';
export { minesLayout } from './mapper';
export {
  minesMultiplier,
  floorMultiplier,
  maxSafeReveals,
  MINES_HOUSE_EDGE,
  MINES_GRID_SIZE,
  MINES_MIN_MINES,
  MINES_MAX_MINES,
} from './multiplier';
export { MinesEngine, type MinesEngineConfig } from './engine';
export const gameType = 'mines';
