import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed } from '@crazycase/provably-fair';
import { plinkoBucketFromPath, plinkoPath } from './mapper';
import type { PlinkoRows } from './types';

describe('plinkoPath', () => {
  // 32-byte hex string (64 chars). Bit-pattern friendly: 0xff = RRRRRRRR, 0x00 = LLLLLLLL.
  const ALL_R = 'ff'.repeat(32);
  const ALL_L = '00'.repeat(32);
  const SAMPLE = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';

  it('is deterministic for the same (rngHex, rows)', () => {
    expect(plinkoPath(SAMPLE, 16)).toEqual(plinkoPath(SAMPLE, 16));
    expect(plinkoPath(SAMPLE, 12)).toEqual(plinkoPath(SAMPLE, 12));
    expect(plinkoPath(SAMPLE, 8)).toEqual(plinkoPath(SAMPLE, 8));
  });

  it('returns exactly `rows` steps', () => {
    for (const rows of [8, 12, 16] as PlinkoRows[]) {
      expect(plinkoPath(SAMPLE, rows)).toHaveLength(rows);
    }
  });

  it('every step is L or R', () => {
    const path = plinkoPath(SAMPLE, 16);
    for (const s of path) {
      expect(s === 'L' || s === 'R').toBe(true);
    }
  });

  it('all-bits-1 hex produces all-R path', () => {
    expect(plinkoPath(ALL_R, 16)).toEqual(new Array(16).fill('R'));
    expect(plinkoPath(ALL_R, 12)).toEqual(new Array(12).fill('R'));
    expect(plinkoPath(ALL_R, 8)).toEqual(new Array(8).fill('R'));
  });

  it('all-bits-0 hex produces all-L path', () => {
    expect(plinkoPath(ALL_L, 16)).toEqual(new Array(16).fill('L'));
    expect(plinkoPath(ALL_L, 12)).toEqual(new Array(12).fill('L'));
    expect(plinkoPath(ALL_L, 8)).toEqual(new Array(8).fill('L'));
  });

  it('MSB-first within a byte: 0x80 = RLLLLLLL for rows=8', () => {
    // 0x80 = 1000_0000. MSB-first: R, L, L, L, L, L, L, L.
    const hex = '80' + '00'.repeat(31);
    expect(plinkoPath(hex, 8)).toEqual(['R', 'L', 'L', 'L', 'L', 'L', 'L', 'L']);
  });

  it('throws for non-integer or zero rows', () => {
    expect(() => plinkoPath(SAMPLE, 0)).toThrow(/rows/);
    expect(() => plinkoPath(SAMPLE, -1 as PlinkoRows)).toThrow(/rows/);
    expect(() => plinkoPath(SAMPLE, 3.5 as unknown as PlinkoRows)).toThrow(/rows/);
  });

  it('throws on invalid rngHex inputs', () => {
    expect(() => plinkoPath('', 8)).toThrow(/rngHex/);
    expect(() => plinkoPath('abc', 8)).toThrow(/rngHex/);
    expect(() => plinkoPath('xyz0', 8)).toThrow(/rngHex/);
  });

  it('throws when rngHex has fewer bytes than required for rows', () => {
    // 1 byte (2 hex chars) → max 8 bits → fails for rows=12.
    expect(() => plinkoPath('ff', 12)).toThrow(/bytes/);
  });

  it('different rngHex produces different paths (collisions vanishingly rare)', async () => {
    const a = await createServerSeed();
    const b = await createServerSeed();
    const rngA = await computeHMAC(a, 'differ', 1);
    const rngB = await computeHMAC(b, 'differ', 1);
    expect(plinkoPath(rngA, 16)).not.toEqual(plinkoPath(rngB, 16));
  });

  it('bucket distribution approximates Galton-board PMF (rows=8, N=4000)', async () => {
    const seed = await createServerSeed();
    const N = 4000;
    const counts = new Array<number>(9).fill(0);
    for (let nonce = 0; nonce < N; nonce++) {
      const rng = await computeHMAC(seed, 'dist', nonce);
      const path = plinkoPath(rng, 8);
      const bucket = plinkoBucketFromPath(path);
      counts[bucket] = (counts[bucket] ?? 0) + 1;
    }
    // C(8,k)/2^8 expected proportions for k=0..8: 1,8,28,56,70,56,28,8,1 / 256
    const expectedProps = [1, 8, 28, 56, 70, 56, 28, 8, 1].map((c) => c / 256);
    for (let k = 0; k <= 8; k++) {
      const observed = (counts[k] ?? 0) / N;
      const expected = expectedProps[k] as number;
      // Wider tolerance for the rare edge buckets; tight for the centre.
      const tol = expected < 0.05 ? 0.025 : Math.max(0.04, expected * 0.4);
      expect(Math.abs(observed - expected)).toBeLessThan(tol);
    }
  });

  it('bucketFromPath equals the number of R steps', () => {
    const path = plinkoPath(SAMPLE, 16);
    const rCount = path.filter((s) => s === 'R').length;
    expect(plinkoBucketFromPath(path)).toBe(rCount);
  });

  it('bucket index is always in [0, rows]', () => {
    for (const rows of [8, 12, 16] as PlinkoRows[]) {
      const bucket = plinkoBucketFromPath(plinkoPath(SAMPLE, rows));
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThanOrEqual(rows);
    }
  });
});
