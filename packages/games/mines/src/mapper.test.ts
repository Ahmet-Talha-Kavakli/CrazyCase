import { describe, expect, it } from 'vitest';
import { computeHMAC } from '@crazycase/provably-fair';
import { minesLayout } from './mapper';
import { tileCount } from './types';

const SERVER_SEED_HEX_A = 'a'.repeat(64);
const SERVER_SEED_HEX_B = 'b'.repeat(64);
const RNG_SAMPLE = 'a'.repeat(64);

describe('minesLayout', () => {
  it('returns the requested number of distinct tile indices (5×5)', async () => {
    const rng = await computeHMAC(SERVER_SEED_HEX_A, 'client-seed-1', 1);
    for (const mineCount of [1, 3, 5, 10, 24]) {
      const mines = minesLayout(rng, mineCount, 5);
      expect(mines).toHaveLength(mineCount);
      expect(new Set(mines).size).toBe(mineCount);
      for (const m of mines) {
        expect(m).toBeGreaterThanOrEqual(0);
        expect(m).toBeLessThan(tileCount(5));
      }
    }
  });

  it('works on 3×3 and 7×7 grids', async () => {
    const rng = await computeHMAC(SERVER_SEED_HEX_A, 'client', 1);
    const small = minesLayout(rng, 2, 3);
    expect(small).toHaveLength(2);
    expect(small.every((m) => m >= 0 && m < 9)).toBe(true);

    const big = minesLayout(rng, 8, 7);
    expect(big).toHaveLength(8);
    expect(big.every((m) => m >= 0 && m < 49)).toBe(true);
  });

  it('returns indices sorted ascending', async () => {
    const rng = await computeHMAC(SERVER_SEED_HEX_B, 'client-seed-2', 42);
    const mines = minesLayout(rng, 7, 5);
    for (let i = 1; i < mines.length; i++) {
      expect(mines[i]).toBeGreaterThan(mines[i - 1]!);
    }
  });

  it('is deterministic: same HMAC → same layout', () => {
    const a = minesLayout(RNG_SAMPLE, 5, 5);
    const b = minesLayout(RNG_SAMPLE, 5, 5);
    expect(a).toEqual(b);
  });

  it('different HMACs produce different layouts', async () => {
    const rngA = await computeHMAC(SERVER_SEED_HEX_A, 'client', 1);
    const rngB = await computeHMAC(SERVER_SEED_HEX_B, 'client', 1);
    expect(minesLayout(rngA, 3, 5)).not.toEqual(minesLayout(rngB, 3, 5));
  });

  it('throws on short HMAC input', () => {
    expect(() => minesLayout('deadbeef', 3, 5)).toThrow();
  });

  it('throws on out-of-range mineCount', () => {
    expect(() => minesLayout(RNG_SAMPLE, 0, 5)).toThrow();
    expect(() => minesLayout(RNG_SAMPLE, 25, 5)).toThrow();
    expect(() => minesLayout(RNG_SAMPLE, 9, 3)).toThrow();
  });
});
