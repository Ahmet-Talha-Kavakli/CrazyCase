import { BaseGameRoom } from './base.js';

/**
 * CaseBattleRoom — game-specific Durable Object.
 * Game logic (tick loop, bet acceptance, outcome computation) goes here.
 */
export class CaseBattleRoom extends BaseGameRoom {
  protected get gameType(): string {
    return 'case-battle-room';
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
