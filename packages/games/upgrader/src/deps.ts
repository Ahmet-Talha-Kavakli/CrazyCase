// Centralised re-export of cross-package types so the engine module stays free of
// transitive import sprawl. Update here if @crazycase/core API surface changes.
export type {
  CC,
  GameEngine,
  Outcome,
  Player,
  RoundContext,
  SkinItem,
  SkinRarity,
  ValidationResult,
} from '@crazycase/core';

export { computeHMAC, bytesToFloat } from '@crazycase/provably-fair';
