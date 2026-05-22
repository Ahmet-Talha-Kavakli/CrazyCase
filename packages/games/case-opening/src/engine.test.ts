import { describe, expect, it } from 'vitest';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { CaseOpeningEngine, InMemoryCaseRegistry } from './engine';
import { SEED_CASES, SEED_CASES_BY_ID } from './cases';
import type { CaseOpeningInput } from './types';

const registry = new InMemoryCaseRegistry(SEED_CASES);
const engine = new CaseOpeningEngine(registry);

const ALICE: Player = { id: 'user_alice', username: 'alice' };

async function buildRoundContext(
  caseId: string,
  bet: bigint,
  nonce: number,
): Promise<RoundContext<CaseOpeningInput>> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  return {
    roundId: `round-${nonce}`,
    gameType: 'case-opening',
    players: [ALICE],
    bets: { [ALICE.id]: bet },
    seeds: { serverSeed, serverSeedHash, clientSeed: 'test-client', nonce },
    input: { caseId },
    startedAt: Date.now(),
  };
}

describe('CaseOpeningEngine.validateBet', () => {
  it('accepts a correct wager for a known case', () => {
    const caseConfig = SEED_CASES_BY_ID['starter-blue']!;
    const result = engine.validateBet(ALICE, caseConfig.priceCC, { caseId: caseConfig.id });
    expect(result.valid).toBe(true);
  });

  it('rejects an unknown case', () => {
    const result = engine.validateBet(ALICE, 100n, { caseId: 'no-such-case' });
    expect(result.valid).toBe(false);
  });

  it('rejects a mismatched wager', () => {
    const caseConfig = SEED_CASES_BY_ID['starter-blue']!;
    const wrongPrice = caseConfig.priceCC + 1n;
    const result = engine.validateBet(ALICE, wrongPrice, { caseId: caseConfig.id });
    expect(result.valid).toBe(false);
  });
});

describe('CaseOpeningEngine.computeOutcome', () => {
  it('produces a winning skin from the case pool', async () => {
    const caseConfig = SEED_CASES_BY_ID['starter-blue']!;
    const ctx = await buildRoundContext(caseConfig.id, caseConfig.priceCC, 1);
    const outcome = await engine.computeOutcome(ctx);

    const poolSkinIds = new Set(caseConfig.pool.map((p) => p.skin.id));
    expect(poolSkinIds.has(outcome.result.wonSkin.id)).toBe(true);
  });

  it('credits the winning skin price as payout to the single bettor', async () => {
    const caseConfig = SEED_CASES_BY_ID['starter-blue']!;
    const ctx = await buildRoundContext(caseConfig.id, caseConfig.priceCC, 2);
    const outcome = await engine.computeOutcome(ctx);

    expect(outcome.payouts[ALICE.id]).toBe(outcome.result.wonSkin.priceCC);
  });

  it('embeds the round id and raw HMAC for audit', async () => {
    const caseConfig = SEED_CASES_BY_ID['starter-blue']!;
    const ctx = await buildRoundContext(caseConfig.id, caseConfig.priceCC, 3);
    const outcome = await engine.computeOutcome(ctx);

    expect(outcome.roundId).toBe(ctx.roundId);
    expect(outcome.rngRaw).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic — identical context yields identical outcome', async () => {
    const caseConfig = SEED_CASES_BY_ID['crimson-vault']!;
    const ctx = await buildRoundContext(caseConfig.id, caseConfig.priceCC, 7);
    const outcome1 = await engine.computeOutcome(ctx);
    const outcome2 = await engine.computeOutcome(ctx);
    expect(outcome1.result.wonSkin.id).toBe(outcome2.result.wonSkin.id);
    expect(outcome1.rngRaw).toBe(outcome2.rngRaw);
  });

  it('throws on an unknown case', async () => {
    const ctx = await buildRoundContext('no-such-case', 250n, 99);
    await expect(engine.computeOutcome(ctx)).rejects.toThrow(/unknown case/);
  });
});
