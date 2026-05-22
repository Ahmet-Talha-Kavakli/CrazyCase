import { computeHMAC, hashServerSeed } from './primitives.js';

export interface VerificationInput {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

export interface VerificationResult {
  valid: boolean;
  rngRaw?: string;
  error?: string;
}

/**
 * Verify that a revealed server seed matches the previously-published hash,
 * then recompute the HMAC and return the raw RNG hex. Game-specific verifiers
 * then map this hex into the round outcome using the same mapper the server used.
 */
export async function verifyRound(input: VerificationInput): Promise<VerificationResult> {
  const expectedHash = await hashServerSeed(input.serverSeed);
  if (expectedHash !== input.serverSeedHash) {
    return { valid: false, error: 'Server seed does not match published hash' };
  }
  const rngRaw = await computeHMAC(input.serverSeed, input.clientSeed, input.nonce);
  return { valid: true, rngRaw };
}
