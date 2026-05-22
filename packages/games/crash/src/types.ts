import type { CC } from '@crazycase/core';

export interface CrashInput {
  /** Wager in CC. Single-player engine accepts one bettor per round. */
  betCC: CC;
  /**
   * Auto-cashout target. If set, the player's cashout multiplier is `min(autoCashout, crashPoint)`.
   * If unset, the player must cash out manually (via separate cashout call before the crash).
   */
  autoCashout?: number;
  /**
   * Manual cashout multiplier — provided by the orchestration layer when the player
   * pressed cashout before the crash. Engine treats `min(this, crashPoint)` as the
   * actual payout multiplier. Manual + auto are mutually exclusive in normal flow;
   * if both are provided, manual wins.
   */
  manualCashout?: number;
}

export interface CrashResult {
  crashPoint: number;
  cashoutMultiplier: number | null;
  busted: boolean;
  payoutCC: CC;
}
