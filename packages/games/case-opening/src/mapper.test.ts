import { describe, expect, it } from 'vitest';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { SkinPoolItem } from './types';
import { caseRoll } from './mapper';

const TEST_POOL: SkinPoolItem[] = [
  { weight: 80, skin: makeSkin('common', 100n, 'milspec') },
  { weight: 15, skin: makeSkin('uncommon', 300n, 'restricted') },
  { weight: 4, skin: makeSkin('rare', 1500n, 'classified') },
  { weight: 1, skin: makeSkin('mythic', 50000n, 'covert') },
];

function makeSkin(id: string, priceCC: bigint, rarity: 'milspec' | 'restricted' | 'classified' | 'covert') {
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

describe('caseRoll', () => {
  it('is deterministic for identical inputs', () => {
    const rngHex = 'a3f1b27c8e0d456f9b1ac3e58d27f0b8c4a9e7d6f2348b1c5a9e7d6f2348b1c5';
    const result1 = caseRoll(rngHex, TEST_POOL);
    const result2 = caseRoll(rngHex, TEST_POOL);
    expect(result1.skin.id).toBe(result2.skin.id);
  });

  it('picks the first item when target is 0', () => {
    // bytesToFloat('00000000', 0) === 0 → target is 0 → first item with positive weight
    const result = caseRoll('00000000' + '00'.repeat(28), TEST_POOL);
    expect(result.skin.id).toBe('common');
  });

  it('picks the last item when target is at the top of the range', () => {
    // bytesToFloat('ffffffff', 0) is very close to 1 → target is near totalWeight
    const result = caseRoll('ffffffff' + '00'.repeat(28), TEST_POOL);
    expect(result.skin.id).toBe('mythic');
  });

  it('produces a distribution that matches the configured weights over many rolls', async () => {
    const serverSeed = await createServerSeed();
    const clientSeed = 'distribution-test';
    const counts = new Map<string, number>();
    const N = 5000;

    for (let nonce = 0; nonce < N; nonce++) {
      const rngHex = await computeHMAC(serverSeed, clientSeed, nonce);
      const result = caseRoll(rngHex, TEST_POOL);
      counts.set(result.skin.id, (counts.get(result.skin.id) ?? 0) + 1);
    }

    const totalWeight = TEST_POOL.reduce((sum, item) => sum + item.weight, 0);
    for (const item of TEST_POOL) {
      const expected = item.weight / totalWeight;
      const actual = (counts.get(item.skin.id) ?? 0) / N;
      const tolerance = Math.max(0.02, expected * 0.5); // looser tolerance for rare items
      expect(Math.abs(actual - expected)).toBeLessThan(tolerance);
    }
  });

  it('throws when pool is empty', () => {
    expect(() => caseRoll('a'.repeat(64), [])).toThrow(/empty/);
  });

  it('throws when a pool item has non-positive weight', () => {
    const bad: SkinPoolItem[] = [
      { weight: 50, skin: makeSkin('a', 100n, 'milspec') },
      { weight: 0, skin: makeSkin('b', 100n, 'milspec') },
    ];
    expect(() => caseRoll('a'.repeat(64), bad)).toThrow(/non-positive/);
  });

  it('is verifiable: third party with (serverSeed, clientSeed, nonce, pool) reproduces the result', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const clientSeed = 'verify-test';
    const nonce = 42;

    const serverRng = await computeHMAC(serverSeed, clientSeed, nonce);
    const serverResult = caseRoll(serverRng, TEST_POOL);

    // Third-party verification — same inputs, same outcome.
    const verifierHash = await hashServerSeed(serverSeed);
    expect(verifierHash).toBe(serverSeedHash);

    const verifierRng = await computeHMAC(serverSeed, clientSeed, nonce);
    const verifierResult = caseRoll(verifierRng, TEST_POOL);

    expect(verifierResult.skin.id).toBe(serverResult.skin.id);
  });
});
