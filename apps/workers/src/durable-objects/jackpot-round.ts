import { BaseGameRoom } from './base.js';

/**
 * JackpotRound — game-specific Durable Object.
 * Game logic (tick loop, bet acceptance, outcome computation) goes here.
 */
export class JackpotRound extends BaseGameRoom {
  protected get gameType(): string {
    return 'jackpot-round';
  }

  protected async snapshot(): Promise<unknown> {
    const seed = await this.ensureSeed();
    return {
      gameType: this.gameType,
      serverSeedHash: seed.serverSeedHash,
      nonce: this.nonce,
    };
  }
}
