export type {
  PlinkoInput,
  PlinkoResult,
  PlinkoRisk,
  PlinkoRows,
  PlinkoStep,
} from './types';
export { plinkoPath, plinkoBucketFromPath } from './mapper';
export {
  PLINKO_MULTIPLIERS,
  PLINKO_ROWS_VALUES,
  PLINKO_RISK_VALUES,
  PLINKO_DEFAULT_ROWS,
  PLINKO_DEFAULT_RISK,
  plinkoMultiplier,
  plinkoBucketPMF,
  plinkoExpectedRTP,
  plinkoTier,
  type PlinkoTier,
} from './multipliers';
export { PlinkoEngine, type PlinkoEngineConfig } from './engine';
export const gameType = 'plinko';
