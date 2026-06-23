import 'server-only';
import {
  UPGRADER_HOUSE_EDGE,
  UPGRADER_MAX_PROBABILITY,
  multiplierForUpgrade,
  probabilityForUpgrade,
  upgraderRoll,
} from '@crazycase/game-upgrader';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import { pushLiveDrop } from './live-drops';
import { getSupabaseAdmin } from './supabase-admin';
import { loadSkinPool, poolItemSync } from './skin-pool';
import type { UpgraderPoolItem } from './upgrader-pool.generated';

/**
 * Per-player upgrader room — single-player, single-shot. Player stakes CC (the
 * "source" value), picks a pool skin as the target, and rolls once. The fair
 * probability `source / target` is multiplied by the house edge (5%). Win →
 * payout = target.priceCC. Loss → payout = 0 (source consumed).
 *
 * V1 wagers in CC only. The on-win payout is the skin's CC value, credited to
 * wallet (no real-skin inventory minting yet — that's V2 with Steam linkage).
 */

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_RECENT = 60;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const GAME_KIND = 'upgrader' as const;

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
  probability: number;
  rollValue: number;
  won: boolean;
  targetSkinId: string;
  targetHashName: string;
  targetImage: string;
  targetRarity: string;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

const SESSIONS = new Map<string, Session>();
const globalForSessions = globalThis as unknown as { __upgraderSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__upgraderSessions === undefined) {
    globalForSessions.__upgraderSessions = SESSIONS;
  }
  return globalForSessions.__upgraderSessions;
}

function touch(s: Session): void { s.lastTouchedAt = Date.now(); }

function gc(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of store()) if (s.lastTouchedAt < cutoff) store().delete(id);
}

export class UpgraderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpgraderError';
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

// ---------------------------------------------------------------------------
// Pool lookup (delegates to the live DB-backed skin-pool loader)
// ---------------------------------------------------------------------------

export async function poolItem(id: string): Promise<UpgraderPoolItem | undefined> {
  await loadSkinPool();
  return poolItemSync(id);
}

export async function poolList(): Promise<UpgraderPoolItem[]> {
  return loadSkinPool();
}

// ---------------------------------------------------------------------------
// Spin (single-shot)
// ---------------------------------------------------------------------------

export interface SpinInput {
  userId: string;
  username: string;
  isGuest: boolean;
  /** user_inventory.id of the source skin the player is upgrading. */
  sourceInventoryId: string;
  /** Pool skin id to target. */
  targetSkinId: string;
}

export interface SpinResult {
  roundId: string;
  won: boolean;
  rollValue: number;
  probability: number;
  multiplier: number;
  betCC: string;
  payoutCC: string;
  targetSkinId: string;
  targetHashName: string;
  targetImage: string;
  targetRarity: string;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  newServerSeedHash: string;
  newClientSeed: string;
  newNonce: number;
}

export async function spinRound(input: SpinInput): Promise<SpinResult> {
  if (input.isGuest) {
    throw new UpgraderError('Skin upgrade için giriş yapmalısın');
  }

  // Warm the live pool cache; once loaded poolItemSync is just a Map.get.
  await loadSkinPool();
  const target = poolItemSync(input.targetSkinId);
  if (!target) throw new UpgraderError('Hedef skin bulunamadı');

  const supabase = getSupabaseAdmin();

  // Load + lock the source inventory row. We don't have row-level locks in
  // Supabase REST, so we read it then mark consumed atomically post-roll.
  const { data: invRow, error: invErr } = await supabase
    .from('user_inventory')
    .select('id, skin_id, current_value_cc, status')
    .eq('id', input.sourceInventoryId)
    .eq('user_id', input.userId)
    .eq('status', 'available')
    .single();
  if (invErr || !invRow) {
    throw new UpgraderError('Kaynak skin envanterde bulunamadı');
  }
  const sourceCC = BigInt(invRow.current_value_cc as number);
  if (sourceCC < MIN_BET_CC) throw new UpgraderError('Kaynak skin değeri çok düşük');
  if (sourceCC > MAX_BET_CC) throw new UpgraderError('Kaynak skin değeri çok yüksek');

  const targetCC = BigInt(target.priceCC);
  if (targetCC <= sourceCC) {
    throw new UpgraderError('Hedef, kaynaktan daha pahalı olmalı');
  }
  const probability = probabilityForUpgrade(
    sourceCC,
    targetCC,
    UPGRADER_HOUSE_EDGE,
    UPGRADER_MAX_PROBABILITY,
  );
  if (probability <= 0) throw new UpgraderError('Geçersiz upgrade oranı');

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

  const rngRaw = await computeHMAC(session.serverSeed, session.clientSeed, nonce);
  const rollValue = upgraderRoll(rngRaw);
  const multiplier = multiplierForUpgrade(sourceCC, targetCC);
  const won = rollValue < probability;
  const payoutCC: bigint = won ? targetCC : 0n;

  const { data: roundRow, error: roundErr } = await supabase
    .from('game_rounds')
    .insert({
      game: GAME_KIND,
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
    throw new UpgraderError(`game_rounds insert failed: ${roundErr?.message ?? 'no row'}`);
  }
  const dbRoundId = roundRow.id as string;

  const { data: betRow, error: betErr } = await supabase
    .from('game_bets')
    .insert({
      round_id: dbRoundId,
      user_id: input.userId,
      game: GAME_KIND,
      mode: 'skin',
      stake_cc: Number(sourceCC),
      payout_cc: Number(payoutCC),
      multiplier: won ? multiplier : null,
      status: won ? 'cashed_out' : 'lost',
      auto_cashout: null,
      payload: {
        sourceInventoryId: input.sourceInventoryId,
        sourceSkinId: invRow.skin_id,
        targetSkinId: input.targetSkinId,
        targetHashName: target.hashName,
        rollValue,
        probability,
      },
      settled_at: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (betErr || !betRow) {
    await supabase.from('game_rounds').delete().eq('id', dbRoundId);
    throw new UpgraderError(`game_bets insert failed: ${betErr?.message ?? 'no row'}`);
  }
  const betId = betRow.id as string;

  // Consume source skin. The `user_inventory.status` enum only includes
  // 'available' and 'sold' — there is no 'consumed' value, so we DELETE
  // the row outright (matches the contracts settle pattern). Conditional
  // delete via `.eq('status', 'available')` blocks double-spend.
  const { data: consumed, error: consumeErr } = await supabase
    .from('user_inventory')
    .delete()
    .eq('id', input.sourceInventoryId)
    .eq('user_id', input.userId)
    .eq('status', 'available')
    .select('id')
    .single();
  if (consumeErr || !consumed) {
    await supabase.from('game_bets').delete().eq('id', betId);
    await supabase.from('game_rounds').delete().eq('id', dbRoundId);
    throw new UpgraderError('Kaynak skin bu sırada kullanıldı, tekrar dene');
  }

  // Credit won skin on win.
  if (won) {
    await supabase.from('user_inventory').insert({
      user_id: input.userId,
      skin_id: target.id,
      acquired_price_cc: Number(payoutCC),
      current_value_cc: Number(payoutCC),
      source: 'upgrader',
      source_ref: `upgrader:${betId}`,
      status: 'available',
    });
  }

  recordHistory(session, {
    roundId,
    betCC: sourceCC,
    payoutCC,
    multiplier,
    probability,
    rollValue,
    won,
    target,
    rngRaw,
    nonce,
  });

  if (won) {
    pushLiveDrop({
      playerId: session.userId,
      username: session.username,
      gameType: 'upgrader',
      outcomeLabel: `${multiplier.toFixed(2)}×`,
      multiplier,
      netCC: (payoutCC - sourceCC).toString(),
      payoutCC: payoutCC.toString(),
    });
  }

  await supabase
    .from('game_rounds')
    .update({
      server_seed: session.serverSeed,
      result: {
        rollValue,
        probability,
        multiplier,
        won,
        payoutCC: payoutCC.toString(),
        targetSkinId: input.targetSkinId,
        sourceInventoryId: input.sourceInventoryId,
      },
      ended_at: new Date().toISOString(),
    })
    .eq('id', dbRoundId);

  const previousServerSeed = session.serverSeed;
  const previousServerSeedHash = session.serverSeedHash;
  const previousClientSeed = session.clientSeed;
  const previousNonce = nonce;

  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.nonce = 0;

  return {
    roundId,
    won,
    rollValue,
    probability,
    multiplier,
    betCC: sourceCC.toString(),
    payoutCC: payoutCC.toString(),
    targetSkinId: target.id,
    targetHashName: target.hashName,
    targetImage: target.image,
    targetRarity: target.rarity,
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
    probability: number;
    rollValue: number;
    won: boolean;
    target: UpgraderPoolItem;
    rngRaw: string;
    nonce: number;
  },
): void {
  session.recentRounds.unshift({
    roundId: data.roundId,
    betCC: data.betCC.toString(),
    payoutCC: data.payoutCC.toString(),
    multiplier: data.multiplier,
    probability: data.probability,
    rollValue: data.rollValue,
    won: data.won,
    targetSkinId: data.target.id,
    targetHashName: data.target.hashName,
    targetImage: data.target.image,
    targetRarity: data.target.rarity,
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
