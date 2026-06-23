import 'server-only';
import {
  diceMultiplier,
  diceRoll,
  floorMultiplier,
  winChance,
} from '@crazycase/game-dice';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { createWalletService, type WalletService } from '@crazycase/wallet';
import { pushLiveDrop } from './live-drops';
import { getSupabaseAdmin } from './supabase-admin';
import {
  loadSourceSkin,
  consumeSourceSkin,
  creditRandomSkinForPayout,
  type CreditedSkin,
} from './skin-mode';

/**
 * Per-player dice room. Unlike crash/mines/tower, dice is a single-shot game:
 * one roll per round, win-or-lose immediately. No cashout, no reveal sequence.
 * The endpoint flow is just `roll` → resolved outcome.
 */

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_RECENT = 60;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const GAME_KIND = 'dice' as const;

export type BetMode = 'cc' | 'skin';

interface Session {
  userId: string;
  username: string;
  isGuest: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
  recentRounds: SettledRound[];
}

export interface SettledRound {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  guess: number;
  roll: number;
  won: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

const SESSIONS = new Map<string, Session>();
const globalForSessions = globalThis as unknown as { __diceSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__diceSessions === undefined) {
    globalForSessions.__diceSessions = SESSIONS;
  }
  return globalForSessions.__diceSessions;
}

function wallet(): WalletService {
  return createWalletService(getSupabaseAdmin());
}

function touch(s: Session): void {
  s.lastTouchedAt = Date.now();
}

function gc(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of store()) {
    if (s.lastTouchedAt < cutoff) store().delete(id);
  }
}

export class DiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiceError';
  }
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export interface SessionPublic {
  userId: string;
  username: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

export async function ensureSession(opts: {
  userId: string;
  username: string;
  isGuest: boolean;
}): Promise<SessionPublic> {
  gc();
  const existing = store().get(opts.userId);
  if (existing) {
    touch(existing);
    existing.username = opts.username;
    return publicSession(existing);
  }
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const now = Date.now();
  const session: Session = {
    userId: opts.userId,
    username: opts.username,
    isGuest: opts.isGuest,
    serverSeed,
    serverSeedHash,
    clientSeed: defaultClientSeed(),
    nonce: 0,
    createdAt: now,
    lastTouchedAt: now,
    recentRounds: [],
  };
  store().set(opts.userId, session);
  return publicSession(session);
}

export async function rotateSeeds(userId: string, clientSeed?: string): Promise<SessionPublic> {
  const session = store().get(userId);
  if (!session) throw new DiceError('Session not found');
  touch(session);
  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.clientSeed = sanitiseClientSeed(clientSeed) ?? defaultClientSeed();
  session.nonce = 0;
  return publicSession(session);
}

function publicSession(s: Session): SessionPublic {
  return {
    userId: s.userId,
    username: s.username,
    serverSeedHash: s.serverSeedHash,
    clientSeed: s.clientSeed,
    nonce: s.nonce,
  };
}

function defaultClientSeed(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitiseClientSeed(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim().slice(0, 64);
  if (trimmed.length < 4) return null;
  return /^[A-Za-z0-9_\-:.]+$/.test(trimmed) ? trimmed : null;
}

// ---------------------------------------------------------------------------
// Roll (single-shot)
// ---------------------------------------------------------------------------

export interface RollInput {
  userId: string;
  username: string;
  isGuest: boolean;
  mode: BetMode;
  betCC: bigint;
  guess: number;
  /** Skin mode only: single inventory row id used as the stake. */
  sourceInventoryId?: string;
}

export interface RollResult {
  roundId: string;
  roll: number;
  guess: number;
  won: boolean;
  winChance: number;
  multiplier: number;
  betCC: string;
  payoutCC: string;
  /** Skin mode only: the skin credited to the inventory on a win. */
  wonSkin: {
    id: string;
    inventoryId: string;
    name: string;
    imageUrl: string;
    rarity: string;
    priceCC: string;
  } | null;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  newServerSeedHash: string;
  newClientSeed: string;
  newNonce: number;
}

export async function rollRound(input: RollInput): Promise<RollResult> {
  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new DiceError('Minimum bet is $0.10');
    if (input.betCC > MAX_BET_CC) throw new DiceError('Bet exceeds maximum');
  } else if (!input.sourceInventoryId) {
    throw new DiceError('Skin bet requires a source inventory item');
  }
  if (input.isGuest && input.mode === 'skin') {
    throw new DiceError('Sign in to bet with skins');
  }
  if (!Number.isInteger(input.guess) || input.guess < 1 || input.guess > 6) {
    throw new DiceError('guess must be an integer between 1 and 6');
  }

  await ensureSession({
    userId: input.userId,
    username: input.username,
    isGuest: input.isGuest,
  });
  const session = store().get(input.userId)!;
  touch(session);
  session.username = input.username;
  session.isGuest = input.isGuest;

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${input.userId.slice(0, 8)}-${nonce}-${Date.now().toString(36)}`;

  // Compute outcome up front. We resolve in-memory first; DB writes are
  // gated on auth (guests skip them).
  const rngRaw = await computeHMAC(session.serverSeed, session.clientSeed, nonce);
  const roll = diceRoll(rngRaw);
  const chance = winChance();
  const multiplier = floorMultiplier(diceMultiplier());
  const won = roll === input.guess;

  let stakeCC: bigint = input.betCC;
  let payoutCC: bigint = 0n;
  let betId: string | null = null;
  let dbRoundId: string | null = null;
  let wonSkin: CreditedSkin | null = null;

  if (!input.isGuest) {
    const supabase = getSupabaseAdmin();
    const { data: roundRow, error: roundErr } = await supabase
      .from('game_rounds')
      .insert({
        game: GAME_KIND,
        // round_number is globally-unique across all players of a given game,
        // so we can't use the per-session nonce. Use (epoch_ms * 1000 + nonce%1000)
        // to stay monotonic and effectively collision-free.
        round_number: Date.now() * 1000 + (nonce % 1000),
        server_seed_hash: session.serverSeedHash,
        server_seed: null,
        client_seed: session.clientSeed,
        nonce,
        result: {},
        started_at: new Date().toISOString(),
        ended_at: null,
      })
      .select('id')
      .single();
    if (roundErr || !roundRow) {
      throw new DiceError(`game_rounds insert failed: ${roundErr?.message ?? 'no row'}`);
    }
    dbRoundId = roundRow.id as string;

    // Resolve skin-mode stake from the source inventory row before opening
    // the bet row, so we can persist the right stake_cc up front.
    let provisionalStake = 0;
    if (input.mode === 'cc') {
      provisionalStake = Number(input.betCC);
    } else {
      const src = await loadSourceSkin(input.userId, input.sourceInventoryId!);
      if (src.valueCC < MIN_BET_CC) {
        throw new DiceError('Kaynak skin değeri minimum bahisin altında');
      }
      if (src.valueCC > MAX_BET_CC) {
        throw new DiceError('Kaynak skin değeri maksimum bahisi aşıyor');
      }
      stakeCC = src.valueCC;
      provisionalStake = Number(src.valueCC);
    }

    const { data: betRow, error: betErr } = await supabase
      .from('game_bets')
      .insert({
        round_id: dbRoundId,
        user_id: input.userId,
        game: GAME_KIND,
        mode: input.mode,
        stake_cc: provisionalStake,
        payout_cc: 0,
        multiplier: null,
        status: 'placed',
        auto_cashout: null,
        payload:
          input.mode === 'skin'
            ? { guess: input.guess, sourceInventoryId: input.sourceInventoryId }
            : { guess: input.guess },
        settled_at: null,
      })
      .select('id')
      .single();
    if (betErr || !betRow) {
      throw new DiceError(`game_bets insert failed: ${betErr?.message ?? 'no row'}`);
    }
    betId = betRow.id as string;

    try {
      if (input.mode === 'cc') {
        await wallet().apply({
          userId: input.userId,
          kind: 'bet_lock',
          deltaCc: -input.betCC,
          refTable: 'game_bets',
          refId: betId,
          idempotencyKey: `bet_lock:${betId}`,
          metadata: { game: GAME_KIND, roundId, guess: input.guess },
        });
        stakeCC = input.betCC;
      } else {
        await consumeSourceSkin(input.userId, input.sourceInventoryId!, `dice:${betId}`);
      }
    } catch (err) {
      await supabase.from('game_bets').delete().eq('id', betId);
      await supabase.from('game_rounds').delete().eq('id', dbRoundId);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  payoutCC = won ? (stakeCC * BigInt(Math.round(multiplier * 10_000))) / 10_000n : 0n;

  // Live drop + history (every roll, win or lose, gets recorded locally)
  recordHistory(session, {
    roundId,
    betCC: stakeCC,
    payoutCC,
    multiplier,
    guess: input.guess,
    roll,
    won,
    rngRaw,
    nonce,
  });

  if (won) {
    pushLiveDrop({
      playerId: session.userId,
      username: session.username,
      gameType: 'dice',
      outcomeLabel: `${multiplier.toFixed(2)}×`,
      multiplier,
      netCC: (payoutCC - stakeCC).toString(),
      payoutCC: payoutCC.toString(),
    });
  }

  // DB settlement (real users only)
  if (!input.isGuest && betId !== null && dbRoundId !== null) {
    const supabase = getSupabaseAdmin();
    const { error: betErr } = await supabase
      .from('game_bets')
      .update({
        status: won ? 'cashed_out' : 'lost',
        payout_cc: Number(payoutCC),
        multiplier: won ? multiplier : null,
        settled_at: new Date().toISOString(),
      })
      .eq('id', betId);
    if (betErr) throw new DiceError(`game_bets settle update failed: ${betErr.message}`);

    if (won && input.mode === 'cc') {
      await wallet().apply({
        userId: input.userId,
        kind: 'bet_settle_win',
        deltaCc: payoutCC,
        refTable: 'game_bets',
        refId: betId,
        idempotencyKey: `win:${betId}`,
        metadata: { game: GAME_KIND, multiplier, guess: input.guess },
      });
    } else if (won && input.mode === 'skin') {
      wonSkin = await creditRandomSkinForPayout(
        input.userId,
        payoutCC,
        'dice',
        `dice:${betId}`,
      );
    }
    // Skin-mode loss: source already DELETEd during stake; nothing to do.

    await supabase
      .from('game_rounds')
      .update({
        server_seed: session.serverSeed,
        result: {
          roll,
          guess: input.guess,
          won,
          multiplier,
          payoutCC: payoutCC.toString(),
        },
        ended_at: new Date().toISOString(),
      })
      .eq('id', dbRoundId);
  }

  // Rotate seeds after each roll — dice rolls are one-shot, so a fresh seed
  // window per round keeps the verifier story simple (one (server,client) per
  // nonce, with full reveal in the response).
  const previousServerSeed = session.serverSeed;
  const previousServerSeedHash = session.serverSeedHash;
  const previousClientSeed = session.clientSeed;
  const previousNonce = nonce;

  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.nonce = 0;

  return {
    roundId,
    roll,
    guess: input.guess,
    won,
    winChance: chance,
    multiplier,
    betCC: stakeCC.toString(),
    payoutCC: payoutCC.toString(),
    wonSkin: wonSkin === null ? null : {
      id: wonSkin.id,
      inventoryId: wonSkin.inventoryId,
      name: wonSkin.name,
      imageUrl: wonSkin.imageUrl,
      rarity: wonSkin.rarity,
      priceCC: wonSkin.priceCC.toString(),
    },
    serverSeed: previousServerSeed,
    serverSeedHash: previousServerSeedHash,
    clientSeed: previousClientSeed,
    nonce: previousNonce,
    rngRaw,
    newServerSeedHash: session.serverSeedHash,
    newClientSeed: session.clientSeed,
    newNonce: 0,
  };
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function recordHistory(
  session: Session,
  data: {
    roundId: string;
    betCC: bigint;
    payoutCC: bigint;
    multiplier: number;
    guess: number;
    roll: number;
    won: boolean;
    rngRaw: string;
    nonce: number;
  },
): void {
  session.recentRounds.unshift({
    roundId: data.roundId,
    betCC: data.betCC.toString(),
    payoutCC: data.payoutCC.toString(),
    multiplier: data.multiplier,
    guess: data.guess,
    roll: data.roll,
    won: data.won,
    serverSeed: session.serverSeed,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    nonce: data.nonce,
    rngRaw: data.rngRaw,
    endedAt: Date.now(),
  });
  if (session.recentRounds.length > MAX_RECENT) {
    session.recentRounds.length = MAX_RECENT;
  }
}

export function getRecentRounds(userId: string, limit: number = 20): SettledRound[] {
  const session = store().get(userId);
  if (!session) return [];
  return session.recentRounds.slice(0, Math.max(0, Math.min(limit, MAX_RECENT)));
}
