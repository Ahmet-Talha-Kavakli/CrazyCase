import { describe, expect, it } from 'vitest';
import { bytesToFloat, bytesToInt, computeHMAC, createServerSeed, hashServerSeed } from './primitives.js';
import { verifyRound } from './verify.js';

describe('createServerSeed', () => {
  it('produces a 64-char hex string (32 bytes)', async () => {
    const seed = await createServerSeed();
    expect(seed).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces unique seeds across calls', async () => {
    const seeds = await Promise.all(Array.from({ length: 100 }, () => createServerSeed()));
    expect(new Set(seeds).size).toBe(100);
  });
});

describe('hashServerSeed', () => {
  it('is deterministic for a given input', async () => {
    const seed = 'a'.repeat(64);
    const hash1 = await hashServerSeed(seed);
    const hash2 = await hashServerSeed(seed);
    expect(hash1).toBe(hash2);
  });

  it('produces a 64-char hex string (32 bytes / SHA-256)', async () => {
    const hash = await hashServerSeed('test-seed');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('computeHMAC', () => {
  it('is deterministic for given (serverSeed, clientSeed, nonce)', async () => {
    const serverSeed = '0'.repeat(64);
    const result1 = await computeHMAC(serverSeed, 'client-1', 1);
    const result2 = await computeHMAC(serverSeed, 'client-1', 1);
    expect(result1).toBe(result2);
  });

  it('produces different output for different nonces', async () => {
    const serverSeed = '0'.repeat(64);
    const result1 = await computeHMAC(serverSeed, 'client-1', 1);
    const result2 = await computeHMAC(serverSeed, 'client-1', 2);
    expect(result1).not.toBe(result2);
  });
});

describe('bytesToInt', () => {
  it('reads bytes as big-endian unsigned int', () => {
    expect(bytesToInt('ff', 0, 1)).toBe(255);
    expect(bytesToInt('00ff', 0, 2)).toBe(255);
    expect(bytesToInt('0100', 0, 2)).toBe(256);
    expect(bytesToInt('ffffffff', 0, 4)).toBe(0xffffffff);
  });
});

describe('bytesToFloat', () => {
  it('produces values in [0, 1)', () => {
    expect(bytesToFloat('00000000', 0)).toBe(0);
    expect(bytesToFloat('ffffffff', 0)).toBeLessThan(1);
    expect(bytesToFloat('ffffffff', 0)).toBeGreaterThan(0.999);
  });
});

describe('verifyRound', () => {
  it('confirms valid (serverSeed, hash, clientSeed, nonce)', async () => {
    const serverSeed = await createServerSeed();
    const serverSeedHash = await hashServerSeed(serverSeed);
    const result = await verifyRound({
      serverSeed,
      serverSeedHash,
      clientSeed: 'client-1',
      nonce: 42,
    });
    expect(result.valid).toBe(true);
    expect(result.rngRaw).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects when server seed does not match hash', async () => {
    const serverSeed = await createServerSeed();
    const wrongHash = await hashServerSeed('different-seed');
    const result = await verifyRound({
      serverSeed,
      serverSeedHash: wrongHash,
      clientSeed: 'client-1',
      nonce: 1,
    });
    expect(result.valid).toBe(false);
  });
});
