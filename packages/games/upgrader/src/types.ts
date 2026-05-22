import type { CC } from '@crazycase/core';

/**
 * Upgrader is single-player. The player puts in *one* skin (source) and bets
 * for a more valuable *target* skin from the catalogue. The success probability
 * is derived from the price ratio (with a house edge applied) and the round is
 * settled by a uniform PF roll over [0, 1).
 *
 * Lifecycle:
 *   1. Client picks (sourceSkinId, targetSkinId) and submits.
 *   2. Server computes probability from (sourcePriceCC, targetPriceCC, houseEdge).
 *   3. Server rolls; if `roll < probability` → won, otherwise → lost.
 *
 * The source skin is *always* consumed (regardless of outcome). On win, the
 * orchestrator credits the target skin to the player's inventory.
 */
export interface UpgraderInput {
  sourceSkinId: string;
  sourcePriceCC: CC;
  targetSkinId: string;
  targetPriceCC: CC;
}

export interface UpgraderResult {
  /** True if the PF roll landed inside the success arc. */
  won: boolean;
  /** Uniform float in [0, 1) computed from the HMAC. */
  rollValue: number;
  /** Computed success probability in [0, 1]. */
  probability: number;
  /** Multiplier displayed in the UI = target / source. Capped at maxProb's inverse. */
  multiplier: number;
  /** Id of the target skin — credited to inventory on win, dropped on loss. */
  targetSkinId: string;
}
