import { BaseGameRoom } from './base.js';

/**
 * CoinflipMatch — game-specific Durable Object.
 * Game logic (tick loop, bet acceptance, outcome computation) goes here.
 */
export class CoinflipMatch extends BaseGameRoom {
  protected get gameType(): string {
    return 'coinflip-match';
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
