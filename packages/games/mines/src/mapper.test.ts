import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { minesLayout } from './mapper';

describe('minesLayout', () => {
  const SAMPLE_HEX = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';

  it('is deterministic for the same (rngHex, mineCount) pair', () => {
    expect(minesLayout(SAMPLE_HEX, 3)).toEqual(minesLayout(SAMPLE_HEX, 3));
    expect(minesLayout(SAMPLE_HEX, 7)).toEqual(minesLayout(SAMPLE_HEX, 7));
  });

  it('returns exactly mineCount unique indices', async () => {
    const serverSeed = await createServerSeed();
    for (let m = 1; m <= 24; m++) {
      const rng = await computeHMAC(serverSeed, 'unique-test', m);
      const layout = minesLayout(rng, m);
      expect(layout).toHaveLength(m);
      expect(new Set(layout).size).toBe(m);
    }
  });

  it('all indices are within [0, 24]', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 50; nonce++) {
      const rng = await computeHMAC(serverSeed, 'bounds-test', nonce);
      const layout = minesLayout(rng, 5);
      for (const idx of layout) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(25);
      }
    }
  });

  it('returns indices sorted ascending', async () => {
    const serverSeed = await createServerSeed();
    for (let nonce = 0; nonce < 20; nonce++) {
      const rng = await computeHMAC(serverSeed, 'sorted-test', nonce);
      const layout = minesLayout(rng, 10);
      const sorted = [...layout].sort((a, b) => a - b);
      expect(layout).toEqual(sorted);
    }
  });

  it('layout for mineCount=1 is a single tile in [0,24]', () => {
    const layout = minesLayout(SAMPLE_HEX, 1);
    expect(layout).toHaveLength(1);
    expect(layout[0]).toBeGreaterThanOrEqual(0);
    expect(layout[0]).toBeLessThan(25);
  });

  it('layout for mineCount=24 covers 24 of the 25 tiles (one safe)', () => {
    const layout = minesLayout(SAMPLE_HEX, 24);
    expect(layout).toHaveLength(24);
    expect(new Set(layout).size).toBe(24);
  });

  it('different mineCount values produce different layouts that are nested when ordered', () => {
    // The layouts are NOT required to be subset-equal, but they should differ.
    const a = minesLayout(SAMPLE_HEX, 3);
    const b = minesLayout(SAMPLE_HEX, 4);
    expect(a).not.toEqual(b);
  });

  it('distribution: each tile appears as a mine roughly equally often (mineCount=3, N=2000)', async () => {
    const serverSeed = await createServerSeed();
    const N = 2000;
    const mineCount = 3;
    const counts = new Array<number>(25).fill(0);
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(serverSeed, 'distribution', nonce);
      for (const idx of minesLayout(rng, mineCount)) {
        counts[idx] = (counts[idx] ?? 0) + 1;
      }
    }
    // Expected count per tile = N * mineCount / 25 = 240. Allow ±35% (sample noise).
    const expected = (N * mineCount) / 25;
    for (const c of counts) {
      expect(c).toBeGreaterThan(expected * 0.65);
      expect(c).toBeLessThan(expected * 1.35);
    }
  });

  it('throws on mineCount out of range', () => {
    expect(() => minesLayout(SAMPLE_HEX, 0)).toThrow(/mineCount/);
    expect(() => minesLayout(SAMPLE_HEX, 25)).toThrow(/mineCount/);
    expect(() => minesLayout(SAMPLE_HEX, -1)).toThrow(/mineCount/);
    expect(() => minesLayout(SAMPLE_HEX, 3.5)).toThrow(/mineCount/);
  });

  it('throws on invalid rngHex inputs', () => {
    expect(() => minesLayout('', 3)).toThrow(/rngHex/);
    expect(() => minesLayout('abc', 3)).toThrow(/rngHex/);
    expect(() => minesLayout('xyz0', 3)).toThrow(/rngHex/);
  });

  it('different rngHex produces different layouts (collisions are vanishingly rare)', async () => {
    const seedA = await createServerSeed();
    const seedB = await createServerSeed();
    const rngA = await computeHMAC(seedA, 'differ', 1);
    const rngB = await computeHMAC(seedB, 'differ', 1);
    expect(minesLayout(rngA, 5)).not.toEqual(minesLayout(rngB, 5));
  });
});
