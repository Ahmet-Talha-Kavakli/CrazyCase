export type { CrashPlusInput, CrashPlusResult } from './types';
export {
  crashPlusPoint,
  crashPlusMultiplier,
  multiplierAt,
  elapsedAtMultiplier,
  type CrashPlusPoint,
} from './mapper';
export { CrashPlusEngine, type CrashPlusEngineConfig } from './engine';
export const gameType = 'crash-plus';
