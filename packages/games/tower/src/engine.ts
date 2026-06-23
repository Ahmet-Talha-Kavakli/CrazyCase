import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { towerLayout } from './mapper';
import { floorMultiplier, towerMultiplier } from './multiplier';
import {
  TOWER_DIFFICULTIES,
  TOWER_DIFFICULTY_CONFIG,
  TOWER_HEIGHT,
  type TowerInput,
  type TowerResult,
} from './types';

export interface TowerEngineConfig {
  minBetCC?: CC;
  maxBetCC?: CC;
}

const DEFAULT_MIN_BET = 10n;
const DEFAULT_MAX_BET = 10_000_000n;

export class TowerEngine implements GameEngine<TowerInput, TowerResult> {
  readonly gameType = 'tower';

  private readonly minBetCC: CC;
  private readonly maxBetCC: CC;

  constructor(config: TowerEngineConfig = {}) {
    this.minBetCC = config.minBetCC ?? DEFAULT_MIN_BET;
    this.maxBetCC = config.maxBetCC ?? DEFAULT_MAX_BET;
  }

  validateBet(_player: Player, wager: CC, input: TowerInput): ValidationResult {
    if (wager !== input.betCC) {
      return { valid: false, reason: 'Wager must equal TowerInput.betCC' };
    }
    if (wager < this.minBetCC) {
      return { valid: false, reason: `Bet below minimum (${this.minBetCC})` };
    }
    if (wager > this.maxBetCC) {
      return { valid: false, reason: `Bet above maximum (${this.maxBetCC})` };
    }
    if (!(TOWER_DIFFICULTIES as readonly string[]).includes(input.difficulty)) {
      return { valid: false, reason: `difficulty must be one of ${TOWER_DIFFICULTIES.join(', ')}` };
    }
    if (input.picks) {
      const width = TOWER_DIFFICULTY_CONFIG[input.difficulty].width;
      if (input.picks.length > TOWER_HEIGHT) {
        return { valid: false, reason: `picks cannot exceed ${TOWER_HEIGHT} rows` };
      }
      for (const p of input.picks) {
        if (!Number.isInteger(p) || p < 0 || p >= width) {
          return { valid: false, reason: 'pick index out of range' };
        }
      }
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<TowerInput>): Promise<Outcome<TowerResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { difficulty, picks = [], cashedOut = false, betCC } = ctx.input;
    const traps = towerLayout(rngRaw, difficulty);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('TowerEngine: no bettor in round context');
    }

    let safeRows = 0;
    let busted = false;
    const walked: number[] = [];
    for (let row = 0; row < picks.length && row < TOWER_HEIGHT; row++) {
      const pick = picks[row]!;
      walked.push(pick);
      if (pick === traps[row]) {
        busted = true;
        break;
      }
      safeRows += 1;
    }

    let finalMultiplier = 0;
    let payoutCC: CC = 0n;
    if (busted) {
      finalMultiplier = 0;
      payoutCC = 0n;
    } else if (cashedOut && safeRows > 0) {
      finalMultiplier = floorMultiplier(towerMultiplier(safeRows, difficulty));
      payoutCC = (betCC * BigInt(Math.round(finalMultiplier * 100))) / 100n;
    } else if (cashedOut && safeRows === 0) {
      // Refund a cashout with no progress — defensive.
      finalMultiplier = 1.0;
      payoutCC = betCC;
    } else {
      // Abandoned: refund.
      finalMultiplier = 1.0;
      payoutCC = betCC;
    }

    return {
      roundId: ctx.roundId,
      result: { traps, picks: walked, busted, finalMultiplier, payoutCC },
      payouts: { [playerId]: payoutCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
