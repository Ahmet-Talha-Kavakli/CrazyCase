import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { plinkoBucketFromPath, plinkoPath } from './mapper';
import {
  PLINKO_RISK_VALUES,
  PLINKO_ROWS_VALUES,
  plinkoMultiplier,
} from './multipliers';
import type { PlinkoInput, PlinkoResult, PlinkoRisk, PlinkoRows } from './types';

export interface PlinkoEngineConfig {
  /** Minimum bet in CC. Default 10 CC (= $0.10). */
  minBetCC?: CC;
  /** Maximum bet in CC. Default 10,000,000 CC (= $100k). Free-play. */
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

function isPlinkoRows(v: unknown): v is PlinkoRows {
  return PLINKO_ROWS_VALUES.includes(v as PlinkoRows);
}

function isPlinkoRisk(v: unknown): v is PlinkoRisk {
  return PLINKO_RISK_VALUES.includes(v as PlinkoRisk);
}

/**
 * Plinko engine — single-player. The whole round resolves in one shot from the
 * HMAC bytes, mirroring Stake's reference implementation:
 *
 *   1. compute HMAC(serverSeed, clientSeed, nonce) → rngHex
 *   2. walk bits of rngHex → bounce path (length = rows)
 *   3. bucketIndex = count of 'R' steps
 *   4. multiplier  = PLINKO_MULTIPLIERS[rows][risk][bucketIndex]
 *   5. payoutCC    = floor(betCC × multiplier)  (integer-cent math)
 *
 * The PF mapper (`plinkoPath`) is re-exported so the in-browser verifier can
 * reconstruct the trajectory independently from the revealed server seed.
 */
export class PlinkoEngine implements GameEngine<PlinkoInput, PlinkoResult> {
  readonly gameType = 'plinko';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: PlinkoEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: PlinkoInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal PlinkoInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!isPlinkoRows(input.rows)) {
      return { valid: false, reason: `rows must be one of ${PLINKO_ROWS_VALUES.join(', ')}` };
    }
    if (!isPlinkoRisk(input.risk)) {
      return { valid: false, reason: `risk must be one of ${PLINKO_RISK_VALUES.join(', ')}` };
    }
    return { valid: true };
  }

  /**
   * Pure resolver — exposed so session managers can compute and stash the
   * outcome at startRound without going through a full RoundContext. Mirrors
   * MinesEngine.precomputeLayout in spirit.
   */
  static async resolve(
    serverSeed: string,
    clientSeed: string,
    nonce: number,
    rows: PlinkoRows,
    risk: PlinkoRisk,
    betCC: CC,
  ): Promise<{ result: PlinkoResult; rngRaw: string }> {
    const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
    const path = plinkoPath(rngRaw, rows);
    const bucketIndex = plinkoBucketFromPath(path);
    const multiplier = plinkoMultiplier(rows, risk, bucketIndex);
    const payoutCC = (betCC * BigInt(Math.round(multiplier * 100))) / 100n;
    return {
      result: { path, bucketIndex, multiplier, payoutCC, rows, risk },
      rngRaw,
    };
  }

  async computeOutcome(ctx: RoundContext<PlinkoInput>): Promise<Outcome<PlinkoResult>> {
    const { betCC, rows, risk } = ctx.input;
    if (!isPlinkoRows(rows)) {
      throw new Error(`PlinkoEngine: unsupported rows (${String(rows)})`);
    }
    if (!isPlinkoRisk(risk)) {
      throw new Error(`PlinkoEngine: unsupported risk (${String(risk)})`);
    }

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('PlinkoEngine: no bettor in round context');
    }
    const bet = ctx.bets[playerId];
    if (bet === undefined) {
      throw new Error('PlinkoEngine: missing bet for bettor');
    }
    if (bet !== betCC) {
      throw new Error('PlinkoEngine: bet/wager mismatch');
    }

    const { result, rngRaw } = await PlinkoEngine.resolve(
      ctx.seeds.serverSeed,
      ctx.seeds.clientSeed,
      ctx.seeds.nonce,
      rows,
      risk,
      betCC,
    );

    return {
      roundId: ctx.roundId,
      result,
      payouts: { [playerId]: result.payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
