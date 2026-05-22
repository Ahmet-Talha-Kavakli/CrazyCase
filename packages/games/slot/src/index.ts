export type {
  SlotInput,
  SlotResult,
  SlotSymbol,
  WinGroup,
} from './types';
export { SLOT_REELS, SLOT_ROWS, SLOT_CELLS } from './types';
export { slotSpin, pickSymbol } from './mapper';
export { detectWins } from './wins';
export {
  SYMBOLS,
  SYMBOLS_TOTAL_WEIGHT,
  MIN_WIN_COUNT,
  symbolSpec,
  symbolMultiplier,
  expectedSlotRTP,
  type SymbolSpec,
} from './symbols';
export { SlotEngine, type SlotEngineConfig } from './engine';
export const gameType = 'slot';
