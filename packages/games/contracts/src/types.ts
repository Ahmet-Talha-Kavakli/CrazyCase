import type { SkinItem, SkinRarity } from './deps';

/**
 * A weighted entry in a contract output pool. The mapper picks one of these by
 * computing a uniform float from the HMAC and walking the cumulative weight
 * axis. Identical to the case-opening SkinPoolItem shape so the verifier can
 * reuse the same algorithm.
 */
export interface SkinPoolItem {
  skin: SkinItem;
  /**
   * Selection weight relative to other items in the pool. Higher = more likely.
   * Weights do not need to sum to any specific total — the mapper normalises
   * against the pool's total. Must be a positive number.
   */
  weight: number;
}

/**
 * Input the player submits to start a contract.
 *
 * `sourceSkinIds` is the player-side list of inventory instance ids being
 * sacrificed; the orchestrator (the API route) is responsible for resolving
 * those to actual skin items and verifying ownership before invoking the
 * engine. The engine itself only needs the resolved rarity to validate the
 * shape of the deal.
 */
export interface ContractsInput {
  /** Inventory instance ids the player is sacrificing — must be exactly 10. */
  sourceSkinIds: string[];
  /** Rarity tier all 10 source skins share. */
  sourceRarity: SkinRarity;
  /** Rarity tier the player is promoting to — must equal nextRarity(sourceRarity). */
  targetRarity: SkinRarity;
}

/**
 * Result of running a contract. The orchestrator uses this to deduct the 10
 * source skins from the player's inventory and credit them with the winning
 * skin.
 */
export interface ContractsResult {
  /** The id of the winning skin within the target-tier pool. */
  wonSkinId: string;
  /** Full skin payload — what the UI renders and the inventory stores. */
  wonSkin: SkinItem;
  /** Hex-encoded HMAC output used by the verifier to reproduce the outcome. */
  rngRaw: string;
  /** Snapshot of the source rarity / target rarity for audit + history. */
  sourceRarity: SkinRarity;
  targetRarity: SkinRarity;
}
