export type { UpgraderInput, UpgraderResult } from './types';
export {
  upgraderRoll,
  probabilityForUpgrade,
  multiplierForUpgrade,
  UPGRADER_HOUSE_EDGE,
  UPGRADER_MAX_PROBABILITY,
} from './mapper';
export { UpgraderEngine, type UpgraderEngineConfig } from './engine';
export const gameType = 'upgrader';
