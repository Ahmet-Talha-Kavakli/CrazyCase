import type { CC } from '@crazycase/core';

/**
 * Coinflip sides.
 *
 *  - `T`  = Terrorist  (orange face of the coin)
 *  - `CT` = Counter-Terrorist (blue face of the coin)
 *
 * Industry standard for CSGO coinflip sites (hellcase / csgoempire / etc.).
 */
export type CoinflipSide = 'T' | 'CT';

/**
 * Single-shot input describing the player creating the coinflip.
 *
 * Joining is modelled as a separate orchestration step — the engine only ever
 * sees a fully-paired coinflip with both players present in `RoundContext`.
 */
export interface CoinflipInput {
  creatorId: string;
  creatorSide: CoinflipSide;
  betCC: CC;
}

export interface CoinflipResult {
  /** Winning side, derived from the HMAC parity. */
  winnerSide: CoinflipSide;
  /** Player-id of the winner. Set when both seats are filled. */
  winnerId: string;
  /** Amount credited to the winner (already net of house edge). */
  payoutCC: CC;
  /** First-byte parity from the HMAC: 0 → T, 1 → CT. Used for verification. */
  rngParity: 0 | 1;
}
