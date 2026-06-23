import { describe, expect, it } from 'vitest';
import { computeHMAC } from '@crazycase/provably-fair';
import type { SkinItem } from '@crazycase/core';
import { contractRoll, filterPool, outputBand } from './mapper';
import type { ContractPoolItem } from './types';

const SEED_A = 'a'.repeat(64);

function skin(id: string, priceCC: bigint, rarity: SkinItem['rarity'] = 'milspec'): SkinItem {
  return {
    id,
    name: `Test ${id}`,
    weapon: 'AK-47',
    exterior: 'FT',
    rarity,
    priceCC,
    imageUrl: '',
  };
}

describe('outputBand', () => {
  it('easy stays close to input', () => {
    const b = outputBand(1000n, 'easy');
    expect(b.minCC).toBe(600n);
    expect(b.maxCC).toBe(1520n); // 0.6 .. 1.6 × 0.95 = 1.52×
  });
  it('hard swings wide', () => {
    const b = outputBand(1000n, 'hard');
    expect(b.minCC).toBe(100n);
    expect(b.maxCC).toBeGreaterThan(5000n);
  });
  it('guarantees max > min even on tiny inputs', () => {
    const b = outputBand(1n, 'easy');
    expect(b.maxCC).toBeGreaterThan(b.minCC);
  });
});

describe('filterPool', () => {
  const pool: ContractPoolItem[] = [
    { skin: skin('a', 500n), weight: 1 },
    { skin: skin('b', 1000n), weight: 1 },
    { skin: skin('c', 2000n), weight: 1 },
    { skin: skin('d', 8000n), weight: 1 },
  ];
  it('filters to band', () => {
    const got = filterPool(pool, { minCC: 800n, maxCC: 2500n });
    expect(got.map((p) => p.skin.id)).toEqual(['b', 'c']);
  });
  it('falls back to closest single skin when band empty', () => {
    const got = filterPool(pool, { minCC: 10_000n, maxCC: 20_000n });
    expect(got).toHaveLength(1);
    expect(got[0]!.skin.id).toBe('d');
  });
});

describe('contractRoll', () => {
  const pool: ContractPoolItem[] = [
    { skin: skin('a', 100n), weight: 5 },
    { skin: skin('b', 200n), weight: 3 },
    { skin: skin('c', 300n), weight: 2 },
  ];
  it('is deterministic for same HMAC', async () => {
    const rng = await computeHMAC(SEED_A, 'cli', 1);
    expect(contractRoll(rng, pool).skin.id).toBe(contractRoll(rng, pool).skin.id);
  });
  it('weighted distribution holds across 2000 samples', async () => {
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 2000; i++) {
      const rng = await computeHMAC(SEED_A, 'cli', i);
      const item = contractRoll(rng, pool);
      counts[item.skin.id]! += 1;
    }
    // Weights 5:3:2 = 50% / 30% / 20% — allow ±5pp drift on 2k samples.
    expect(counts.a).toBeGreaterThan(900);
    expect(counts.a).toBeLessThan(1100);
    expect(counts.b).toBeGreaterThan(500);
    expect(counts.b).toBeLessThan(700);
    expect(counts.c).toBeGreaterThan(300);
    expect(counts.c).toBeLessThan(500);
  });
  it('throws on empty pool', () => {
    expect(() => contractRoll('a'.repeat(64), [])).toThrow();
  });
});
