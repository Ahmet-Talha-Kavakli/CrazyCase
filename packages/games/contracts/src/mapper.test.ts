import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { SkinRarity } from './deps';
import { contractsRoll } from './mapper';
import type { SkinPoolItem } from './types';

function makeSkin(id: string, priceCC: bigint, rarity: SkinRarity) {
  return {
    id,
    name: id,
    weapon: 'test',
    exterior: 'FT' as const,
    rarity,
    priceCC,
    imageUrl: '',
  };
}

const TEST_POOL: SkinPoolItem[] = [
  { weight: 1, skin: makeSkin('a', 100n, 'restricted') },
  { weight: 1, skin: makeSkin('b', 200n, 'restricted') },
  { weight: 1, skin: makeSkin('c', 300n, 'restricted') },
  { weight: 1, skin: makeSkin('d', 400n, 'restricted') },
];

const WEIGHTED_POOL: SkinPoolItem[] = [
  { weight: 80, skin: makeSkin('common', 100n, 'classified') },
  { weight: 15, skin: makeSkin('uncommon', 300n, 'classified') },
  { weight: 4, skin: makeSkin('rare', 1500n, 'classified') },
  { weight: 1, skin: makeSkin('mythic', 50000n, 'classified') },
];

describe('contractsRoll', () => {
  it('is deterministic for identical inputs', () => {
    const rngHex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    const r1 = contractsRoll(rngHex, TEST_POOL);
    const r2 = contractsRoll(rngHex, TEST_POOL);
    expect(r1.skin.id).toBe(r2.skin.id);
  });

  it('picks the first item when target is 0', () => {
    const result = contractsRoll('00000000' + '00'.repeat(28), TEST_POOL);
    expect(result.skin.id).toBe('a');
  });

  it('picks the last item when target is at the top of the range', () => {
    const result = contractsRoll('ffffffff' + '00'.repeat(28), TEST_POOL);
    expect(result.skin.id).toBe('d');
  });

  it('produces a uniform distribution across an equal-weight pool', async () => {
    const serverSeed = await createServerSeed();
    const clientSeed = 'contracts-uniform';
    const counts = new Map<string, number>();
    const N = 4000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rngHex = await computeHMAC(serverSeed, clientSeed, nonce);
      const result = contractsRoll(rngHex, TEST_POOL);
      counts.set(result.skin.id, (counts.get(result.skin.id) ?? 0) + 1);
    }
    const expectedShare = 1 / TEST_POOL.length;
    for (const item of TEST_POOL) {
      const actual = (counts.get(item.skin.id) ?? 0) / N;
      expect(Math.abs(actual - expectedShare)).toBeLessThan(0.04);
    }
  });

  it('produces a weighted distribution matching the pool weights', async () => {
    const serverSeed = await createServerSeed();
    const clientSeed = 'contracts-weighted';
    const counts = new Map<string, number>();
    const N = 5000;
    for (let nonce = 0; nonce < N; nonce++) {
      const rngHex = await computeHMAC(serverSeed, clientSeed, nonce);
      const result = contractsRoll(rngHex, WEIGHTED_POOL);
      counts.set(result.skin.id, (counts.get(result.skin.id) ?? 0) + 1);
    }
    const totalWeight = WEIGHTED_POOL.reduce((s, p) => s + p.weight, 0);
    for (const item of WEIGHTED_POOL) {
      const expected = item.weight / totalWeight;
      const actual = (counts.get(item.skin.id) ?? 0) / N;
      const tolerance = Math.max(0.02, expected * 0.6);
      expect(Math.abs(actual - expected)).toBeLessThan(tolerance);
    }
  });

  it('throws when pool is empty', () => {
    expect(() => contractsRoll('a'.repeat(64), [])).toThrow(/empty/);
  });

  it('throws when a pool item has non-positive weight', () => {
    const bad: SkinPoolItem[] = [
      { weight: 50, skin: makeSkin('a', 100n, 'restricted') },
      { weight: 0, skin: makeSkin('b', 100n, 'restricted') },
    ];
    expect(() => contractsRoll('a'.repeat(64), bad)).toThrow(/non-positive/);
  });

  it('is verifiable: third party with (serverSeed, clientSeed, nonce, pool) reproduces the result', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const clientSeed = 'contracts-verify';
    const nonce = 7;

    const serverRng = await computeHMAC(serverSeed, clientSeed, nonce);
    const serverResult = contractsRoll(serverRng, TEST_POOL);

    const verifierHash = await hashServerSeed(serverSeed);
    expect(verifierHash).toBe(serverSeedHash);
    const verifierRng = await computeHMAC(serverSeed, clientSeed, nonce);
    const verifierResult = contractsRoll(verifierRng, TEST_POOL);
    expect(verifierResult.skin.id).toBe(serverResult.skin.id);
  });
});
