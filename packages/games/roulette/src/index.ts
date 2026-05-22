export type { RouletteColor, RouletteBet, RouletteInput, RouletteResult } from './types';
export { PAYOUT_MULTIPLIER } from './types';
export { rouletteRoll, colorAtSlot, WHEEL_ORDER, WHEEL_SIZE } from './mapper';
export { RouletteEngine, type RouletteEngineConfig } from './engine';
export const gameType = 'roulette';
