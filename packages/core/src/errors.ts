export class GameError extends Error {
  constructor(message: string, public readonly code: string) {
    super(message);
    this.name = 'GameError';
  }
}

export class InsufficientBalanceError extends GameError {
  constructor(required: bigint, available: bigint) {
    super(`Insufficient balance: required ${required}, available ${available}`, 'INSUFFICIENT_BALANCE');
    this.name = 'InsufficientBalanceError';
  }
}

export class InvalidBetError extends GameError {
  constructor(reason: string) {
    super(`Invalid bet: ${reason}`, 'INVALID_BET');
    this.name = 'InvalidBetError';
  }
}

export class RoundClosedError extends GameError {
  constructor(roundId: string) {
    super(`Round ${roundId} is closed`, 'ROUND_CLOSED');
    this.name = 'RoundClosedError';
  }
}
