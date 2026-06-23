export type { MinesGridSize, MinesInput, MinesResult } from './types';
export {
  MINES_DEFAULT_GRID_SIZE,
  MINES_DEFAULT_MINES,
  MINES_GRID_SIZES,
  MINES_HOUSE_EDGE,
  MINES_MIN_MINES,
  maxMinesFor,
  tileCount,
} from './types';
export { minesLayout } from './mapper';
export { floorMultiplier, maxMultiplier, maxSafeReveals, minesMultiplier } from './multiplier';
export { MinesEngine, type MinesEngineConfig } from './engine';
export const gameType = 'mines';
