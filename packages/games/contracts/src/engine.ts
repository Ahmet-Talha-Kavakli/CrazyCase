import {
  computeHMAC,
  type CC,
  type GameEngine,
  type Outcome,
  type Player,
  type RoundContext,
  type ValidationResult,
} from './deps';
import { contractRoll, filterPool, outputBand } from './mapper';
import {
  CONTRACT_DIFFICULTIES,
  type ContractPoolItem,
  type ContractsInput,
  type ContractsResult,
} from './types';

export interface ContractsEngineConfig {
  minInputCC?: CC;
  maxInputCC?: CC;
}

const DEFAULT_MIN_INPUT = 100n;
const DEFAULT_MAX_INPUT = 100_000_000n;

/**
 * Engine takes a candidate pool out-of-band — the orchestrator (lib/contracts-
 * room.ts) is responsible for assembling the relevant skin universe (e.g.
 * everything within a sensible price range, or a curated subset). The engine
 * only handles bracket math + weighted pick.
 */
export class ContractsEngine implements GameEngine<ContractsInput, ContractsResult> {
  readonly gameType = 'contracts';

  private readonly minInputCC: CC;
  private readonly maxInputCC: CC;
  private readonly candidatePool: readonly ContractPoolItem[];

  constructor(candidatePool: readonly ContractPoolItem[], config: ContractsEngineConfig = {}) {
    this.candidatePool = candidatePool;
    this.minInputCC = config.minInputCC ?? DEFAULT_MIN_INPUT;
    this.maxInputCC = config.maxInputCC ?? DEFAULT_MAX_INPUT;
  }

  validateBet(_player: Player, wager: CC, input: ContractsInput): ValidationResult {
    if (wager !== input.inputValueCC) {
      return { valid: false, reason: 'Wager must equal ContractsInput.inputValueCC' };
    }
    if (wager < this.minInputCC) {
      return { valid: false, reason: `Input value below minimum (${this.minInputCC})` };
    }
    if (wager > this.maxInputCC) {
      return { valid: false, reason: `Input value above maximum (${this.maxInputCC})` };
    }
    if (!(CONTRACT_DIFFICULTIES as readonly string[]).includes(input.difficulty)) {
      return {
        valid: false,
        reason: `difficulty must be one of ${CONTRACT_DIFFICULTIES.join(', ')}`,
      };
    }
    return { valid: true };
  }

  async computeOutcome(ctx: RoundContext<ContractsInput>): Promise<Outcome<ContractsResult>> {
    const rngRaw = await computeHMAC(ctx.seeds.serverSeed, ctx.seeds.clientSeed, ctx.seeds.nonce);
    const { inputValueCC, difficulty } = ctx.input;

    const band = outputBand(inputValueCC, difficulty);
    const eligible = filterPool(this.candidatePool, band);
    if (eligible.length === 0) {
      throw new Error('ContractsEngine: no eligible skins for the requested band');
    }
    const picked = contractRoll(rngRaw, eligible);

    const players = Object.keys(ctx.bets);
    const playerId = players[0];
    if (playerId === undefined) {
      throw new Error('ContractsEngine: no bettor in round context');
    }

    const wonValueCC = picked.skin.priceCC;
    const result: ContractsResult = {
      wonSkin: picked.skin,
      wonValueCC,
      difficulty,
      minOutputCC: band.minCC,
      maxOutputCC: band.maxCC,
      netCC: wonValueCC - inputValueCC,
    };

    return {
      roundId: ctx.roundId,
      result,
      payouts: { [playerId]: wonValueCC },
      rngRaw,
      endedAt: Date.now(),
    };
  }
}
