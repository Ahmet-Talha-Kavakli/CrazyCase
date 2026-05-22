// contracts game engine. Implements GameEngine<TInput, TResult> from @crazycase/core.
// PF mapper is exported so the open-source verifier can reproduce outcomes
// using the same algorithm the server runs.
export type { ContractsInput, ContractsResult, SkinPoolItem } from './types';
export { contractsRoll } from './mapper';
export {
  ContractsEngine,
  InMemoryPoolRegistry,
  type ContractsPoolRegistry,
} from './engine';
export {
  RARITY_CHAIN,
  CONTRACT_INPUT_COUNT,
  nextRarity,
  previousRarity,
} from './rarity-chain';
export { buildSeedPoolsByRarity, seedPoolsByRarity } from './seed-pools';
export const gameType = 'contracts';
