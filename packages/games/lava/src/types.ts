import type { CC } from '@crazycase/core';

export interface LavaInput {
  /** Wager in CC. Single-player engine accepts one bettor per round. */
  betCC: CC;
  /**
   * Auto-drop target (analogous to crash's auto-cashout). If set, the player's
   * release multiplier is `min(autoCashout, crashPoint)`. If unset, the player
   * must release the potato manually before it explodes.
   */
  autoCashout?: number;
  /**
   * Manual release multiplier — provided by the orchestration layer when the
   * player let go of the potato before the explosion. Engine treats
   * `min(this, crashPoint)` as the actual payout multiplier. Manual + auto are
   * mutually exclusive in normal flow; if both are provided, manual wins.
   */
  manualCashout?: number;
}

export interface LavaResult {
  /** The multiplier at which the potato exploded ("crash point"). */
  crashPoint: number;
  /** The multiplier at which the player released the potato, or null if they held too long. */
  cashoutMultiplier: number | null;
  /** True if the player held the potato until it exploded (lost the wager). */
  busted: boolean;
  /** Payout in CC. Zero if busted. */
  payoutCC: CC;
}
