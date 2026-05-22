import type { CoinflipSide } from './types';

/**
 * Coinflip side mapper.
 *
 * The HMAC-SHA256 output is a 64-character hex string. We take the FIRST BYTE
 * (the first two hex characters), interpret it as a uint8 in `[0, 255]`, and
 * fold it down to a single parity bit via `byte & 1`.
 *
 *   parity = 0  → T  wins
 *   parity = 1  → CT wins
 *
 * Why the first byte instead of the whole hex? Because we only need one bit of
 * entropy. The first byte is uniform over `[0, 255]` and `byte & 1` is the
 * cheapest and most auditable way to extract a single fair bit — the same trick
 * every industry-standard CSGO coinflip site uses. The verifier can replicate
 * the math by eye: `parseInt(hex.slice(0,2), 16) & 1`.
 *
 * Distribution: 50/50 over the long run, with deviations only from sampling
 * noise. There is NO house edge applied at the mapper level — the house edge
 * for coinflip is taken from the payout (see engine.ts), not from the side
 * distribution. Keeping the mapper unbiased makes the provably-fair story
 * dramatically easier to audit.
 */
export function coinflipResult(rngHex: string): CoinflipSide {
  return coinflipParity(rngHex) === 0 ? 'T' : 'CT';
}

/**
 * Lower-level: returns the raw parity bit (0 = T, 1 = CT). Exposed so the
 * engine can record the parity alongside the side in the outcome — useful for
 * client-side verification UI.
 */
export function coinflipParity(rngHex: string): 0 | 1 {
  if (rngHex.length < 2) {
    throw new Error('coinflipParity: rngHex must contain at least 2 characters');
  }
  const byte = parseInt(rngHex.slice(0, 2), 16);
  if (!Number.isFinite(byte)) {
    throw new Error(`coinflipParity: invalid hex byte "${rngHex.slice(0, 2)}"`);
  }
  return (byte & 1) === 0 ? 0 : 1;
}
