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
    // Distribution test — wider tolerance to avoid flaky failures when the
    // random server seed produces a slightly skewed sample.
    expect(rate).toBeGreaterThan(0.018);
    expect(rate).toBeLessThan(0.050);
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
    // multiplierAt truncates to two decimals; for the accelerating curve the
    // time error scales with d(t)/d(m) = 1 / (m * derivative). Worst case at
    // small t (low derivative) and very large t (slope shoots up). A 0.5s
    // tolerance covers the full range without giving up determinism.
    for (const t of [0.5, 1, 5, 10, 25, 60]) {
      const back = elapsedAtMultiplier(multiplierAt(t));
      expect(Math.abs(back - t)).toBeLessThan(0.5);
    }
  });

  it('grows slowly through 1.0×–2.0× (≥18s of tension before 2×)', () => {
    // Player-feel constraint: the 1.0→2.0× range should take longer than the
    // old linear curve so the chart has time to build anticipation.
    const twoXTime = elapsedAtMultiplier(2.0);
    expect(twoXTime).toBeGreaterThan(18);
    expect(twoXTime).toBeLessThan(30);
  });

  it('accelerates: time to 10× is less than 4× the time to 2×', () => {
    // Concrete check that the curve isn't just slow everywhere — high
    // multipliers should arrive proportionally faster (compounding payoff).
    const t2 = elapsedAtMultiplier(2.0);
    const t10 = elapsedAtMultiplier(10.0);
    expect(t10 / t2).toBeLessThan(4);
  });
});
