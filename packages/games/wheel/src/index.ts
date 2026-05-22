export type { WheelColor, WheelBet, WheelInput, WheelResult } from './types';
export { WHEEL_PAYOUT } from './types';
export { wheelRoll, colorAtSegment, WHEEL_SEGMENTS, WHEEL_SIZE } from './mapper';
export { WheelEngine, type WheelEngineConfig } from './engine';
export const gameType = 'wheel';
