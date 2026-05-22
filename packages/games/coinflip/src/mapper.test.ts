import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { coinflipParity, coinflipResult } from './mapper';

describe('coinflipParity', () => {
  it('returns 0 for an even first byte', () => {
    // 0x00 → 0
    expect(coinflipParity('00' + 'f'.repeat(62))).toBe(0);
    // 0x42 = 66 (even) → 0
    expect(coinflipParity('42' + 'f'.repeat(62))).toBe(0);
  });

  it('returns 1 for an odd first byte', () => {
    // 0x01 → 1
    expect(coinflipParity('01' + 'f'.repeat(62))).toBe(1);
    // 0xFF = 255 (odd) → 1
    expect(coinflipParity('ff' + 'f'.repeat(62))).toBe(1);
  });

  it('throws on a too-short hex input', () => {
    expect(() => coinflipParity('a')).toThrow(/at least 2/);
  });

  it('throws on a non-hex first byte', () => {
    expect(() => coinflipParity('zz' + 'f'.repeat(62))).toThrow(/invalid hex byte/);
  });
});

describe('coinflipResult', () => {
  it('maps parity 0 → T and parity 1 → CT', () => {
    expect(coinflipResult('00' + 'f'.repeat(62))).toBe('T');
    expect(coinflipResult('01' + 'f'.repeat(62))).toBe('CT');
    expect(coinflipResult('fe' + 'f'.repeat(62))).toBe('T');
    expect(coinflipResult('ff' + 'f'.repeat(62))).toBe('CT');
  });

  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    expect(coinflipResult(hex)).toBe(coinflipResult(hex));
  });

  it('produces ~50/50 T vs CT distribution over 5000 trials', async () => {
    const serverSeed = await createServerSeed();
    const N = 5000;
    let tWins = 0;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      if (coinflipResult(rng) === 'T') tWins++;
    }
    const tRate = tWins / N;
    // Fair coin: expected 0.5, 4σ ≈ 0.028 — tolerate 0.45..0.55.
    expect(tRate).toBeGreaterThan(0.45);
    expect(tRate).toBeLessThan(0.55);
  });

  it('always returns either "T" or "CT"', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 300; nonce++) {
      const rng = await computeHMAC(serverSeed, 'bounds-test', nonce);
      const side = coinflipResult(rng);
      expect(side === 'T' || side === 'CT').toBe(true);
    }
  });

  it('matches the explicit byte-AND-1 reference math', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 50; nonce++) {
      const rng = await computeHMAC(serverSeed, 'reference', nonce);
      const expected = (parseInt(rng.slice(0, 2), 16) & 1) === 0 ? 'T' : 'CT';
      expect(coinflipResult(rng)).toBe(expected);
    }
  });

  it('coinflipParity round-trips with coinflipResult', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 50; nonce++) {
      const rng = await computeHMAC(serverSeed, 'round-trip', nonce);
      const parity = coinflipParity(rng);
      const side = coinflipResult(rng);
      expect(parity === 0 ? 'T' : 'CT').toBe(side);
    }
  });
});
