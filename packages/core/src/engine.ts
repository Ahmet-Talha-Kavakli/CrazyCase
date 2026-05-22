import type { Outcome, Player, RoundContext, ValidationResult, CC } from './types';

/**
 * Every game in the platform implements this interface.
 * Game logic stays pure — no I/O, no database calls. Inputs in, Outcome out.
 * Side effects (balance updates, skin transfers, audit writes) happen in the
 * orchestration layer that calls computeOutcome().
 */
export interface GameEngine<TInput = unknown, TResult = unknown> {
  readonly gameType: string;

  validateBet(player: Player, wager: CC, input: TInput): ValidationResult;

  computeOutcome(ctx: RoundContext<TInput>): Promise<Outcome<TResult>>;
}
