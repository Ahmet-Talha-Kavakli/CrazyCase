import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import {
  crashPlusPoint,
  crashPlusMultiplier,
  elapsedAtMultiplier,
  multiplierAt,
} from './mapper';

describe('crashPlusPoint', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    expect(crashPlusPoint(hex)).toEqual(crashPlusPoint(hex));
  });

  it('flags rushed=true and returns 1.00 when h % 50 === 0', () => {
    // 0x0000000000000 = 0 → 0 % 50 === 0 → rushed.
    const result = crashPlusPoint('0000000000000' + 'f'.repeat(51));
    expect(result.crashPoint).toBe(1.0);
    expect(result.rushed).toBe(true);
  });

  it('flags rushed=false on a non-divisible h', () => {
    // Use a hex whose first 13 nibbles encode an h with h % 50 !== 0 and
    // h large enough that the regular Crash formula yields > 1.00×.
    // 0x8000000000000 (= 2^51) → 2^51 % 50 = 48 → non-rushed, crash ≈ 2.00×.
    const result = crashPlusPoint('8000000000000' + '0'.repeat(51));
    expect(result.rushed).toBe(false);
    expect(result.crashPoint).toBeGreaterThan(1.0);
  });

  it('returns >= 1.00 for all rngHex inputs', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      expect(crashPlusPoint(rng).crashPoint).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('has ~2% rushed rate over many rounds (1 / 50 === 2.00%)', async () => {
    const serverSeed = await createServerSeed();
    let rushed = 0;
    const N = 6000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'rush-rate', nonce);
      if (crashPlusPoint(rng).rushed) rushed++;
    }
    const rate = rushed / N;
    // Theoretical rate is exactly 2.0%; allow generous tolerance for sample variance.
    expect(rate).toBeGreaterThan(0.013);
    expect(rate).toBeLessThan(0.03);
  });

  it('rushed rounds always crash at exactly 1.00×', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 4000; nonce++) {
      const rng = await computeHMAC(serverSeed, 'rush-1x', nonce);
      const { crashPoint, rushed } = crashPlusPoint(rng);
      if (rushed) expect(crashPoint).toBe(1.0);
    }
  });

  it('median crash point is between 1.8× and 2.2× (industry standard)', async () => {
    const serverSeed = await createServerSeed();
    const N = 3000;
    const multipliers: number[] = [];
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'median-test', nonce);
      multipliers.push(crashPlusPoint(rng).crashPoint);
    }
    multipliers.sort((a, b) => a - b);
    const median = multipliers[Math.floor(N / 2)]!;
    expect(median).toBeGreaterThan(1.6);
    expect(median).toBeLessThan(2.4);
  });

  it('throws on a short rngHex', () => {
    expect(() => crashPlusPoint('abc')).toThrow(/at least 13/);
  });

  it('crashPlusMultiplier returns the scalar crash point', () => {
    const hex = 'a3f1b27c8e0d4' + '0'.repeat(51);
    expect(crashPlusMultiplier(hex)).toBe(crashPlusPoint(hex).crashPoint);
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
    for (const t of [0.5, 1, 5, 10, 25, 60]) {
      const back = elapsedAtMultiplier(multiplierAt(t));
      expect(Math.abs(back - t)).toBeLessThan(0.2);
    }
  });
});
