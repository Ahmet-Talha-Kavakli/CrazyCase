import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import {
  multiplierForUpgrade,
  probabilityForUpgrade,
  UPGRADER_HOUSE_EDGE,
  UPGRADER_MAX_PROBABILITY,
  upgraderRoll,
} from './mapper';

describe('upgraderRoll', () => {
  it('returns 0 for an all-zero digest', () => {
    expect(upgraderRoll('00'.repeat(32))).toBe(0);
  });

  it('returns a value strictly less than 1 for an all-FF digest', () => {
    const v = upgraderRoll('ff'.repeat(32));
    expect(v).toBeGreaterThan(0.999);
    expect(v).toBeLessThan(1);
  });

  it('is deterministic for identical inputs', () => {
    const rng = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    expect(upgraderRoll(rng)).toBe(upgraderRoll(rng));
  });

  it('only uses the first 4 bytes of the digest', () => {
    const head = 'a3f1b27c';
    const tail1 = '00'.repeat(28);
    const tail2 = 'ff'.repeat(28);
    expect(upgraderRoll(head + tail1)).toBe(upgraderRoll(head + tail2));
  });

  it('produces a uniform distribution over [0, 1) — mean ≈ 0.5', async () => {
    const serverSeed = await createServerSeed();
    const clientSeed = 'distribution-test';
    let sum = 0;
    const N = 4000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, clientSeed, nonce);
      sum += upgraderRoll(rng);
    }
    const mean = sum / N;
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.03);
  });

  it('is verifiable: same (serverSeed, clientSeed, nonce) reproduces the roll', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const clientSeed = 'verify-test';
    const nonce = 17;

    const rngA = await computeHMAC(serverSeed, clientSeed, nonce);
    const rngB = await computeHMAC(serverSeed, clientSeed, nonce);
    expect(rngA).toBe(rngB);
    expect(upgraderRoll(rngA)).toBe(upgraderRoll(rngB));
    expect(await hashServerSeed(serverSeed)).toBe(serverSeedHash);
  });
});

describe('probabilityForUpgrade', () => {
  it('matches the fair-odds formula times houseEdge', () => {
    // source=100, target=200 → fair=0.5 → p = 0.5 * 0.95 = 0.475
    expect(probabilityForUpgrade(100n, 200n)).toBeCloseTo(0.475, 6);
  });

  it('clamps to maxProbability when source ≈ target', () => {
    // source=99, target=100 → fair=0.99 → 0.99*0.95=0.9405, < 0.95? 0.9405 < 0.95 — yes
    expect(probabilityForUpgrade(99n, 100n)).toBeCloseTo(0.9405, 6);

    // Force a scenario where p would exceed cap by passing a higher edge.
    const p = probabilityForUpgrade(99n, 100n, 1.0, 0.95);
    expect(p).toBe(0.95);
  });

  it('returns 0 when target ≤ source', () => {
    expect(probabilityForUpgrade(100n, 100n)).toBe(0);
    expect(probabilityForUpgrade(100n, 99n)).toBe(0);
    expect(probabilityForUpgrade(100n, 1n)).toBe(0);
  });

  it('returns 0 for non-positive prices', () => {
    expect(probabilityForUpgrade(0n, 100n)).toBe(0);
    expect(probabilityForUpgrade(100n, 0n)).toBe(0);
    expect(probabilityForUpgrade(-1n, 100n)).toBe(0);
  });

  it('returns 0 for invalid houseEdge', () => {
    expect(probabilityForUpgrade(100n, 200n, 0)).toBe(0);
    expect(probabilityForUpgrade(100n, 200n, -0.5)).toBe(0);
    expect(probabilityForUpgrade(100n, 200n, 1.5)).toBe(0);
  });

  it('uses the default house edge 0.95 when not specified', () => {
    const a = probabilityForUpgrade(100n, 400n);
    const b = probabilityForUpgrade(100n, 400n, 0.95);
    expect(a).toBe(b);
  });

  it('default maxProbability is 0.95', () => {
    expect(UPGRADER_MAX_PROBABILITY).toBe(0.95);
    // edge=1, source=950, target=1000 → fair=0.95 → exactly at cap.
    expect(probabilityForUpgrade(950n, 1000n, 1.0)).toBe(0.95);
    // edge=1, source=960, target=1000 → fair=0.96 → capped down.
    expect(probabilityForUpgrade(960n, 1000n, 1.0)).toBe(0.95);
  });

  it('exports the house edge constant 0.95', () => {
    expect(UPGRADER_HOUSE_EDGE).toBe(0.95);
  });

  it('survives huge CC numbers without losing precision (CC under 2^53)', () => {
    const huge = 1_000_000_000_000n; // 1e12, well under 2^53
    expect(probabilityForUpgrade(huge, huge * 2n)).toBeCloseTo(0.5 * 0.95, 6);
  });

  it('monotonically decreases as target / source increases', () => {
    const ps = [200n, 400n, 800n, 1600n].map((t) => probabilityForUpgrade(100n, t));
    for (let i = 1; i < ps.length; i++) {
      expect(ps[i]!).toBeLessThan(ps[i - 1]!);
    }
  });
});

describe('multiplierForUpgrade', () => {
  it('is exactly target/source independent of house edge', () => {
    expect(multiplierForUpgrade(100n, 250n)).toBe(2.5);
    expect(multiplierForUpgrade(1n, 1000n)).toBe(1000);
  });

  it('returns 0 for non-positive source', () => {
    expect(multiplierForUpgrade(0n, 100n)).toBe(0);
  });
});

describe('upgrader RTP', () => {
  it('long-run expected payout converges to (source * houseEdge) — RTP ≈ 95%', async () => {
    // Simulate many rounds with a fixed upgrade ratio. Player risks `source` each round.
    // Expected payout per round = probability * target = (source/target * edge) * target
    //                          = source * edge.
    // → RTP = expectedPayout / source = edge.
    const serverSeed = await createServerSeed();
    const clientSeed = 'rtp-test';
    const source = 100n;
    const target = 250n;
    const N = 3000;

    let payoutTotal = 0n;
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, clientSeed, nonce);
      const p = probabilityForUpgrade(source, target);
      const roll = upgraderRoll(rng);
      if (roll < p) payoutTotal += target;
    }
    const totalRisk = source * BigInt(N);
    const rtp = Number(payoutTotal) / Number(totalRisk);
    // Expected ≈ 0.95, tolerance generous for N=3000.
    expect(rtp).toBeGreaterThan(0.88);
    expect(rtp).toBeLessThan(1.02);
  });
});
