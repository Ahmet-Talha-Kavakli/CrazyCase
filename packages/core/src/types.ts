/**
 * CC (CrazyCoin) — internal currency. 1 CC = $0.01.
 * Stored as bigint to avoid floating point. Display layer divides by 100 for $ representation.
 */
export type CC = bigint;

export interface Player {
  id: string;
  username: string;
  avatarUrl?: string;
}

export interface ProvablyFairSeeds {
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

export interface ProvablyFairProof {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  revealedServerSeed?: string;
}

export interface RoundContext<TInput = unknown> {
  roundId: string;
  gameType: string;
  players: Player[];
  bets: Record<string, CC>;
  seeds: ProvablyFairSeeds;
  input: TInput;
  startedAt: number;
}

export interface Outcome<TResult = unknown> {
  roundId: string;
  result: TResult;
  payouts: Record<string, CC>;
  rngRaw: string;
  endedAt: number;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

export type SkinRarity =
  | 'consumer'
  | 'industrial'
  | 'milspec'
  | 'restricted'
  | 'classified'
  | 'covert'
  | 'contraband';

export type SkinExterior = 'FN' | 'MW' | 'FT' | 'WW' | 'BS';

export interface SkinItem {
  id: string;
  name: string;
  weapon: string;
  exterior: SkinExterior;
  rarity: SkinRarity;
  priceCC: CC;
  imageUrl: string;
  statTrak?: boolean;
  souvenir?: boolean;
}

export interface Wager {
  playerId: string;
  amountCC: CC;
}

export interface Payout {
  playerId: string;
  amountCC: CC;
  skinId?: string;
}
