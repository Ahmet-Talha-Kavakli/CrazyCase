import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import {
  lavaLayoutFromHex,
  turnMultiplier,
  cumulativeMultiplier,
  possibleWinCC,
} from './mapper';
import { BOARD_SIZE, MIN_LAVA, MAX_LAVA, HOUSE_EDGE } from './types';

describe('lavaLayoutFromHex', () => {
  it('is deterministic for the same rngHex', () => {
    const hex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    const a = lavaLayoutFromHex(hex);
    const b = lavaLayoutFromHex(hex);
    expect(a.lavaCells).toEqual(b.lavaCells);
    expect(a.lavaCount).toBe(b.lavaCount);
  });

  it('produces lavaCount in [MIN_LAVA..MAX_LAVA]', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'count-bounds', nonce);
      const layout = lavaLayoutFromHex(rng);
      expect(layout.lavaCount).toBeGreaterThanOrEqual(MIN_LAVA);
      expect(layout.lavaCount).toBeLessThanOrEqual(MAX_LAVA);
      expect(layout.lavaCells.length).toBe(layout.lavaCount);
    }
  });

  it('produces distinct lava indices within [0..BOARD_SIZE)', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 200; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distinct', nonce);
      const { lavaCells } = lavaLayoutFromHex(rng);
      const set = new Set(lavaCells);
      expect(set.size).toBe(lavaCells.length);
      for (const idx of lavaCells) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(BOARD_SIZE);
      }
    }
  });

  it('distributes counts roughly uniformly across [1..6]', async () => {
    const serverSeed = await createServerSeed();
    const N = 6000;
    const buckets = new Map<number, number>();
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'uniform', nonce);
      const { lavaCount } = lavaLayoutFromHex(rng);
      buckets.set(lavaCount, (buckets.get(lavaCount) ?? 0) + 1);
    }
    const expected = N / (MAX_LAVA - MIN_LAVA + 1);
    for (let n = MIN_LAVA; n <= MAX_LAVA; n++) {
      const observed = buckets.get(n) ?? 0;
      expect(observed).toBeGreaterThan(expected * 0.7);
      expect(observed).toBeLessThan(expected * 1.3);
    }
  });

  it('throws on a short rngHex', () => {
    expect(() => lavaLayoutFromHex('abc')).toThrow(/64 hex/);
  });
});

describe('turnMultiplier', () => {
  it('first turn (turnIndex=0) returns BOARD_SIZE/safe * HOUSE_EDGE', () => {
    // 6 lava → 2 safe → 8/2 * 0.97 = 3.88
    expect(turnMultiplier(6, 0)).toBeCloseTo(3.88, 2);
    // 2 lava → 6 safe → 8/6 * 0.97 ≈ 1.293
    expect(turnMultiplier(2, 0)).toBeCloseTo(1.293, 2);
  });

  it('applies +5% per turnIndex (uncapped)', () => {
    const base = turnMultiplier(6, 0);
    expect(turnMultiplier(6, 1)).toBeCloseTo(base * 1.05, 4);
    expect(turnMultiplier(6, 4)).toBeCloseTo(base * 1.2, 4);
    expect(turnMultiplier(6, 20)).toBeCloseTo(base * 2.0, 4);
  });

  it('throws if lavaCount >= BOARD_SIZE', () => {
    expect(() => turnMultiplier(8, 0)).toThrow();
  });
});

describe('cumulativeMultiplier', () => {
  it('empty ladder returns 1', () => {
    expect(cumulativeMultiplier([])).toBe(1);
  });

  it('chains multipliers (product) with streak bonus', () => {
    // Two consecutive 6-lava turns: 3.88 × (3.88 × 1.05) = 15.81 (floored to 15.80)
    const m = cumulativeMultiplier([6, 6]);
    const expected = 3.88 * 3.88 * 1.05;
    expect(m).toBeCloseTo(Math.floor(expected * 100) / 100, 2);
  });
});

describe('possibleWinCC', () => {
  it('returns bet × (current cumulative × next-turn multiplier)', () => {
    // After surviving one 6-lava turn, betCC 1000, next-turn lavaCount 6:
    // possible = 1000 × 3.88 × (3.88 × 1.05) ≈ 15804 (CC, truncated)
    const win = possibleWinCC(1000n, [6], 6);
    expect(win).toBeGreaterThan(15000n);
    expect(win).toBeLessThan(16500n);
  });

  it('is monotonic with bet size', () => {
    const a = possibleWinCC(500n, [3], 4);
    const b = possibleWinCC(1000n, [3], 4);
    expect(b).toBeGreaterThan(a);
  });
});

describe('HOUSE_EDGE constant', () => {
  it('is 0.97 (3% house edge)', () => {
    expect(HOUSE_EDGE).toBe(0.97);
  });
});
