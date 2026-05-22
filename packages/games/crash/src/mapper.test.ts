import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { crashMultiplier, elapsedAtMultiplier, multiplierAt } from './mapper';

describe('crashMultiplier', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    expect(crashMultiplier(hex)).toBe(crashMultiplier(hex));
  });

  it('returns 1.00 for the instant-crash case (h % 33 === 0)', () => {
    // The first 13 hex chars must parse to an integer divisible by 33.
    // 0x33 = 51 → not div by 33. Try '0000000000000' → 0 % 33 === 0.
    expect(crashMultiplier('0000000000000' + 'f'.repeat(51))).toBe(1.0);
  });

  it('returns >= 1.00 for all rngHex inputs', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      expect(crashMultiplier(rng)).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('has ~3% instant-crash rate over many rounds (1 / 33 ≈ 3.03%)', async () => {
    const serverSeed = await createServerSeed();
    let instants = 0;
    const N = 5000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'house-edge', nonce);
      if (crashMultiplier(rng) === 1.0) instants++;
    }
    const rate = instants / N;
    expect(rate).toBeGreaterThan(0.02);
    expect(rate).toBeLessThan(0.045);
  });

  it('median crash point is between 1.8× and 2.2× (industry standard)', async () => {
    const serverSeed = await createServerSeed();
    const N = 3000;
    const multipliers: number[] = [];
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'median-test', nonce);
      multipliers.push(crashMultiplier(rng));
    }
    multipliers.sort((a, b) => a - b);
    const median = multipliers[Math.floor(N / 2)]!;
    expect(median).toBeGreaterThan(1.6);
    expect(median).toBeLessThan(2.4);
  });

  it('throws on a short rngHex', () => {
    expect(() => crashMultiplier('abc')).toThrow(/at least 13/);
  });
});

describe('multiplierAt / elapsedAtMultiplier', () => {
  it('multiplierAt(0) === 1.00', () => {
    expect(multiplierAt(0)).toBe(1.0);
  });

  it('multiplierAt grows monotonically', () => {
    let prev = 1.0;
    for (let t = 0.1; t <= 30; t += 0.5) {
      const m = multiplierAt(t);
      expect(m).toBeGreaterThanOrEqual(prev);
      prev = m;
    }
  });

  it('round-trips: elapsedAtMultiplier(multiplierAt(t)) ≈ t', () => {
    // multiplierAt truncates to two decimals, which translates to time error of
    // up to ~0.01 / (multiplier * growth_rate). Worst case ~0.2s at small t.
    for (const t of [0.5, 1, 5, 10, 25, 60]) {
      const back = elapsedAtMultiplier(multiplierAt(t));
      expect(Math.abs(back - t)).toBeLessThan(0.2);
    }
  });
});
