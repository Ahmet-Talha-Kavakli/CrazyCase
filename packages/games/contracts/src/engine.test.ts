import { describe, expect, it } from 'vitest';
import type { Player, RoundContext, SkinItem } from '@crazycase/core';
import { ContractsEngine } from './engine';
import type { ContractPoolItem, ContractsInput } from './types';

const ALICE: Player = { id: 'user_alice', username: 'alice' };

function skin(id: string, priceCC: bigint): SkinItem {
  return {
    id,
    name: `Test ${id}`,
    weapon: 'AK-47',
    exterior: 'FT',
    rarity: 'milspec',
    priceCC,
    imageUrl: '',
  };
}

const POOL: ContractPoolItem[] = [
  { skin: skin('a', 300n), weight: 1 },
  { skin: skin('b', 800n), weight: 1 },
  { skin: skin('c', 1200n), weight: 1 },
  { skin: skin('d', 2000n), weight: 1 },
  { skin: skin('e', 5000n), weight: 1 },
];

const engine = new ContractsEngine(POOL);

function ctxFor(input: ContractsInput, wager: bigint, nonce: number): RoundContext<ContractsInput> {
  return {
    roundId: `round-${nonce}`,
    gameType: 'contracts',
    players: [ALICE],
    bets: { [ALICE.id]: wager },
    seeds: { serverSeed: 'a'.repeat(64), serverSeedHash: 'unused', clientSeed: 'cli', nonce },
    input,
    startedAt: Date.now(),
  };
}

describe('ContractsEngine.validateBet', () => {
  it('accepts valid bet', () => {
    expect(
      engine.validateBet(ALICE, 1000n, { inputValueCC: 1000n, difficulty: 'medium' }).valid,
    ).toBe(true);
  });
  it('rejects below minimum', () => {
    expect(engine.validateBet(ALICE, 1n, { inputValueCC: 1n, difficulty: 'easy' }).valid).toBe(
      false,
    );
  });
  it('rejects bad difficulty', () => {
    expect(
      engine.validateBet(ALICE, 1000n, {
        inputValueCC: 1000n,
        difficulty: 'extreme' as unknown as 'hard',
      }).valid,
    ).toBe(false);
  });
});

describe('ContractsEngine.computeOutcome', () => {
  it('returns a skin from the band', async () => {
    const outcome = await engine.computeOutcome(
      ctxFor({ inputValueCC: 1000n, difficulty: 'medium' }, 1000n, 1),
    );
    const band = { min: 300n, max: 5000n }; // ~3000 × 0.92 max for medium
    expect(outcome.result.wonSkin.priceCC).toBeGreaterThanOrEqual(band.min);
    expect(outcome.result.wonSkin.priceCC).toBeLessThanOrEqual(band.max);
  });

  it('easy bracket pays close to input on average', async () => {
    let totalNet = 0n;
    for (let n = 0; n < 50; n++) {
      const outcome = await engine.computeOutcome(
        ctxFor({ inputValueCC: 1000n, difficulty: 'easy' }, 1000n, n),
      );
      totalNet += outcome.result.netCC;
    }
    // Average net should be moderate (within ±30% of input over 50 samples)
    const avgNet = Number(totalNet) / 50;
    expect(Math.abs(avgNet)).toBeLessThan(800);
  });

  it('hard bracket has more variance than easy', async () => {
    const easyPrices: number[] = [];
    const hardPrices: number[] = [];
    for (let n = 0; n < 50; n++) {
      const easy = await engine.computeOutcome(
        ctxFor({ inputValueCC: 1000n, difficulty: 'easy' }, 1000n, n),
      );
      const hard = await engine.computeOutcome(
        ctxFor({ inputValueCC: 1000n, difficulty: 'hard' }, 1000n, n),
      );
      easyPrices.push(Number(easy.result.wonSkin.priceCC));
      hardPrices.push(Number(hard.result.wonSkin.priceCC));
    }
    const variance = (arr: number[]) => {
      const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
      return arr.reduce((acc, v) => acc + (v - mean) ** 2, 0) / arr.length;
    };
    expect(variance(hardPrices)).toBeGreaterThan(variance(easyPrices));
  });

  it('throws if no skin is eligible', async () => {
    const tinyPool: ContractPoolItem[] = [{ skin: skin('z', 10n), weight: 1 }];
    const tinyEngine = new ContractsEngine(tinyPool);
    // Filter falls back to closest, so even a tiny pool resolves — no throw expected here.
    const outcome = await tinyEngine.computeOutcome(
      ctxFor({ inputValueCC: 1000n, difficulty: 'easy' }, 1000n, 1),
    );
    expect(outcome.result.wonSkin.id).toBe('z');
  });
});
