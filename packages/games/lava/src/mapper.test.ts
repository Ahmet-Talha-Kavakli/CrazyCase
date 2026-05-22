import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { elapsedAtHeat, lavaCrashPoint, potatoHeatAt } from './mapper';

/**
 * Local copy of Crash's mapper (divisor = 33) used only to assert that Lava's
 * distribution sits below Crash's — keeping this test self-contained avoids a
 * cross-package dev dependency.
 */
const CRASH_E = 2 ** 52;
function referenceCrashMultiplier(rngHex: string): number {
  const h = parseInt(rngHex.slice(0, 13), 16);
  if (h % 33 === 0) return 1.0;
  return Math.max(1.0, Math.floor((CRASH_E / (CRASH_E - h)) * 100) / 100);
}

describe('lavaCrashPoint', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    expect(lavaCrashPoint(hex)).toBe(lavaCrashPoint(hex));
  });

  it('returns 1.00 for the instant-crash case (h % 25 === 0)', () => {
    // First 13 hex chars must parse to an integer divisible by 25.
    // '0000000000000' parses to 0, and 0 % 25 === 0.
    expect(lavaCrashPoint('0000000000000' + 'f'.repeat(51))).toBe(1.0);
  });

  it('returns >= 1.00 for all rngHex inputs', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution-test', nonce);
      expect(lavaCrashPoint(rng)).toBeGreaterThanOrEqual(1.0);
    }
  });

  it('has ~4% instant-crash rate over many rounds (1 / 25 = 4.00%)', async () => {
    const serverSeed = await createServerSeed();
    let instants = 0;
    const N = 5000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'house-edge', nonce);
      if (lavaCrashPoint(rng) === 1.0) instants++;
    }
    const rate = instants / N;
    // ~4%, give a generous band to absorb sampling noise.
    expect(rate).toBeGreaterThan(0.028);
    expect(rate).toBeLessThan(0.055);
  });

  it('median crash point is below Crash median (higher house edge)', async () => {
    const serverSeed = await createServerSeed();
    const N = 3000;
    const lavaMults: number[] = [];
    const crashMults: number[] = [];
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'median-compare', nonce);
      lavaMults.push(lavaCrashPoint(rng));
      crashMults.push(referenceCrashMultiplier(rng));
    }
    lavaMults.sort((a, b) => a - b);
    crashMults.sort((a, b) => a - b);
    const lavaMedian = lavaMults[Math.floor(N / 2)]!;
    const crashMedian = crashMults[Math.floor(N / 2)]!;
    // Lava median must be strictly lower (higher house edge → more instant
    // crashes pulling the lower half of the distribution down).
    expect(lavaMedian).toBeLessThan(crashMedian);
    // And in the documented neighbourhood (~1.7×).
    expect(lavaMedian).toBeGreaterThan(1.4);
    expect(lavaMedian).toBeLessThan(2.0);
  });

  it('throws on a short rngHex', () => {
    expect(() => lavaCrashPoint('abc')).toThrow(/at least 13/);
  });
});

describe('potatoHeatAt / elapsedAtHeat', () => {
  it('potatoHeatAt(0) === 1.00', () => {
    expect(potatoHeatAt(0)).toBe(1.0);
  });

  it('potatoHeatAt grows monotonically', () => {
    let prev = 1.0;
    for (let t = 0.1; t <= 30; t += 0.5) {
      const m = potatoHeatAt(t);
      expect(m).toBeGreaterThanOrEqual(prev);
      prev = m;
    }
  });

  it('round-trips: elapsedAtHeat(potatoHeatAt(t)) ≈ t', () => {
    for (const t of [0.5, 1, 5, 10, 25, 60]) {
      const back = elapsedAtHeat(potatoHeatAt(t));
      expect(Math.abs(back - t)).toBeLessThan(0.2);
    }
  });

  it('grows faster than Crash multiplier — reaches 2× sooner', () => {
    // Lava growth rate 0.075, Crash 0.06. Lava should reach 2× faster.
    const lavaTimeTo2x = elapsedAtHeat(2);
    // Crash takes ln(2)/0.06 ≈ 11.55s; Lava takes ln(2)/0.075 ≈ 9.24s.
    expect(lavaTimeTo2x).toBeLessThan(11);
    expect(lavaTimeTo2x).toBeGreaterThan(8);
  });
});
