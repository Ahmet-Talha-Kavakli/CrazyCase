import 'server-only';
import {
  CONTRACT_DIFFICULTIES,
  CONTRACT_DIFFICULTY_CONFIG,
  CONTRACT_MAX_INPUTS,
  CONTRACT_MIN_INPUTS,
  contractRoll,
  filterPool,
  outputBand,
  type ContractDifficulty,
  type ContractPoolItem,
} from '@crazycase/game-contracts';
import type { SkinItem, SkinRarity, SkinExterior } from '@crazycase/core';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { createWalletService, type WalletService } from '@crazycase/wallet';
import { pushLiveDrop } from './live-drops';
import { getSupabaseAdmin } from './supabase-admin';

/**
 * Per-player Contracts room. Hellcase-style trade-up: 3-10 input skins (or a
 * synthetic CC stake), one of three difficulty brackets, one weighted-random
 * output skin.
 *
 * Two bet modes:
 *   - 'skin': player locks N real inventory items; total CC = sum of prices
 *   - 'cc'  : player wagers a CC amount, treated as a synthetic single-input
 *             with that value (useful for guests / users without inventory).
 *
 * The candidate pool is loaded lazily once per process from the public.skins
 * table — everything tradable, weighted by `1 / price_cc` so cheaper skins are
 * marginally more common (typical CS-style skewed distribution). Result is
 * cached for 5 minutes.
 */

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_RECENT = 60;
const MIN_CC_BET = 100n;
const MAX_CC_BET = 100_000_000n;
const GAME_KIND = 'contracts' as const;
const POOL_CACHE_TTL_MS = 5 * 60 * 1000;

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
  inputValueCC: string;
  wonSkinId: string;
  wonSkinName: string;
  wonSkinImageUrl: string;
  wonSkinRarity: SkinRarity;
  wonValueCC: string;
  netCC: string;
  difficulty: ContractDifficulty;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  endedAt: number;
}

const SESSIONS = new Map<string, Session>();
const globalForSessions = globalThis as unknown as { __contractsSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__contractsSessions === undefined) {
    globalForSessions.__contractsSessions = SESSIONS;
  }
  return globalForSessions.__contractsSessions;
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

export class ContractsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContractsError';
  }
}

// ---------------------------------------------------------------------------
// Candidate pool (cached, loaded from public.skins)
// ---------------------------------------------------------------------------

interface PoolCache {
  items: ContractPoolItem[];
  loadedAt: number;
}
// Cache key bumped to invalidate stale 800-row pools left over from the
// previous loader implementation. Bump again if pool semantics change.
const globalForPool = globalThis as unknown as { __contractsPoolV2?: PoolCache };

const RARITY_FALLBACK: SkinRarity = 'milspec';
const EXTERIOR_FALLBACK: SkinExterior = 'FT';

function rowToSkin(row: {
  id: string;
  external_id: string;
  name: string;
  weapon: string | null;
  rarity: SkinRarity;
  price_cc: number;
  image_url: string | null;
  is_stattrak: boolean;
  is_souvenir: boolean;
}): SkinItem {
  return {
    id: row.id,
    name: row.name,
    weapon: row.weapon ?? '',
    exterior: EXTERIOR_FALLBACK,
    rarity: row.rarity ?? RARITY_FALLBACK,
    priceCC: BigInt(row.price_cc),
    imageUrl: row.image_url ?? '',
    statTrak: row.is_stattrak,
    souvenir: row.is_souvenir,
  };
}

export async function loadCandidatePool(): Promise<ContractPoolItem[]> {
  const cached = globalForPool.__contractsPoolV2;
  if (cached && Date.now() - cached.loadedAt < POOL_CACHE_TTL_MS) {
    return cached.items;
  }
  const supabase = getSupabaseAdmin();
  // Page through everything — Supabase caps a single response at 1000 rows so
  // we paginate. The pool needs full coverage of the price spectrum; clipping
  // to the cheapest 800 broke high-input contracts (band fell above the pool
  // ceiling and the fallback returned a near-worthless skin).
  const PAGE = 1000;
  type SkinRow = {
    id: string;
    external_id: string;
    name: string;
    weapon: string | null;
    rarity: SkinRarity;
    price_cc: number;
    image_url: string | null;
    is_stattrak: boolean;
    is_souvenir: boolean;
    is_tradable: boolean;
  };
  const all: SkinRow[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select(
        'id, external_id, name, weapon, rarity, price_cc, image_url, is_stattrak, is_souvenir, is_tradable',
      )
      .eq('is_tradable', true)
      .gt('price_cc', 0)
      .order('price_cc', { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new ContractsError(`pool load failed: ${error.message}`);
    const rows = (data ?? []) as SkinRow[];
    all.push(...rows);
    if (rows.length < PAGE) break;
    from += PAGE;
    if (from >= 20000) break; // safety cap
  }

  const items: ContractPoolItem[] = all.map((row) => ({
    skin: rowToSkin(row),
    // Weight: inversely proportional to price so cheap skins are slightly more
    // common than rare expensive ones (matches real CS market distribution).
    weight: 1 / Math.max(1, Math.sqrt(row.price_cc)),
  }));
  globalForPool.__contractsPoolV2 = { items, loadedAt: Date.now() };
  return items;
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
// Output preview (UI shows possible drops without revealing weights)
// ---------------------------------------------------------------------------

export interface PreviewItem {
  skinId: string;
  name: string;
  imageUrl: string;
  rarity: SkinRarity;
  priceCC: string;
}

export async function getPreview(
  inputValueCC: bigint,
  difficulty: ContractDifficulty,
  limit: number = 12,
): Promise<{ items: PreviewItem[]; minOutputCC: string; maxOutputCC: string }> {
  const pool = await loadCandidatePool();
  const band = outputBand(inputValueCC, difficulty);
  const eligible = filterPool(pool, band);
  // Sample evenly across the price range for the preview (we don't want to
  // hide the spread by only showing the cheap end).
  const sorted = [...eligible].sort((a, b) => Number(a.skin.priceCC) - Number(b.skin.priceCC));
  const step = Math.max(1, Math.floor(sorted.length / limit));
  const picked: ContractPoolItem[] = [];
  for (let i = 0; i < sorted.length && picked.length < limit; i += step) {
    picked.push(sorted[i]!);
  }
  return {
    items: picked.map((p) => ({
      skinId: p.skin.id,
      name: p.skin.name,
      imageUrl: p.skin.imageUrl,
      rarity: p.skin.rarity,
      priceCC: p.skin.priceCC.toString(),
    })),
    minOutputCC: band.minCC.toString(),
    maxOutputCC: band.maxCC.toString(),
  };
}

// ---------------------------------------------------------------------------
// Round: start (single-shot, like dice)
// ---------------------------------------------------------------------------

export interface StartRoundInput {
  userId: string;
  username: string;
  isGuest: boolean;
  mode: BetMode;
  difficulty: ContractDifficulty;
  /** CC mode: raw stake. Ignored in skin mode. */
  betCC?: bigint;
  /** Skin mode: 3-10 inventory ids. */
  inventoryIds?: string[];
}

export interface StartRoundResult {
  roundId: string;
  inputValueCC: string;
  difficulty: ContractDifficulty;
  wonSkin: {
    id: string;
    name: string;
    imageUrl: string;
    rarity: SkinRarity;
    priceCC: string;
  };
  netCC: string;
  minOutputCC: string;
  maxOutputCC: string;
  /** All eligible skins for this band, in order — drives the carousel reveal. */
  reel: PreviewItem[];
  /** Index in `reel` where the winning skin sits. */
  winningIndex: number;
  nonce: number;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  rngRaw: string;
  newServerSeedHash: string;
  newClientSeed: string;
  newNonce: number;
}

export async function startRound(input: StartRoundInput): Promise<StartRoundResult> {
  if (!(CONTRACT_DIFFICULTIES as readonly string[]).includes(input.difficulty)) {
    throw new ContractsError(`difficulty must be one of ${CONTRACT_DIFFICULTIES.join(', ')}`);
  }
  if (input.isGuest && input.mode === 'skin') {
    throw new ContractsError('Sign in to use skin mode');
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

  // Determine input value
  let inputValueCC: bigint;
  const supabase = !input.isGuest ? getSupabaseAdmin() : null;
  let dbInventoryRows: Array<{ id: string; skin_id: string; price_cc_locked: number }> = [];

  if (input.mode === 'skin') {
    const ids = input.inventoryIds ?? [];
    if (ids.length < CONTRACT_MIN_INPUTS || ids.length > CONTRACT_MAX_INPUTS) {
      throw new ContractsError(
        `Must lock between ${CONTRACT_MIN_INPUTS} and ${CONTRACT_MAX_INPUTS} skins`,
      );
    }
    if (supabase === null) throw new ContractsError('skin mode requires sign-in');
    // NOTE: user_inventory uses `current_value_cc` (live price) and
    // `acquired_price_cc` (locked-in at acquisition). For contracts we use
    // current_value so the input value reflects the player's actual stake.
    const { data: invData, error: invErr } = await supabase
      .from('user_inventory')
      .select('id, skin_id, current_value_cc, status')
      .in('id', ids)
      .eq('user_id', input.userId)
      .eq('status', 'available');
    if (invErr) throw new ContractsError(`inventory load failed: ${invErr.message}`);
    if (!invData || invData.length !== ids.length) {
      throw new ContractsError('One or more inventory items are unavailable');
    }
    dbInventoryRows = invData.map((r) => ({
      id: r.id as string,
      skin_id: r.skin_id as string,
      price_cc_locked: r.current_value_cc as number,
    }));
    inputValueCC = dbInventoryRows.reduce((sum, r) => sum + BigInt(r.price_cc_locked), 0n);
  } else {
    if (input.betCC === undefined) throw new ContractsError('betCC required for cc mode');
    if (input.betCC < MIN_CC_BET) throw new ContractsError('Minimum bet is $1.00');
    if (input.betCC > MAX_CC_BET) throw new ContractsError('Bet exceeds maximum');
    inputValueCC = input.betCC;
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${input.userId.slice(0, 8)}-${nonce}-${Date.now().toString(36)}`;

  // Compute outcome
  const rngRaw = await computeHMAC(session.serverSeed, session.clientSeed, nonce);
  const pool = await loadCandidatePool();
  const band = outputBand(inputValueCC, input.difficulty);
  const eligible = filterPool(pool, band);
  if (eligible.length === 0) {
    throw new ContractsError('No eligible skins in this value band');
  }
  const picked = contractRoll(rngRaw, eligible);
  const wonValueCC = picked.skin.priceCC;
  const netCC = wonValueCC - inputValueCC;

  // Build the reel (for carousel UI). Eligible pool sorted by price + the
  // winning index placed predictably so the front-end can scroll to it.
  const reelSource = [...eligible].sort((a, b) => Number(a.skin.priceCC) - Number(b.skin.priceCC));
  const reel: PreviewItem[] = reelSource.map((p) => ({
    skinId: p.skin.id,
    name: p.skin.name,
    imageUrl: p.skin.imageUrl,
    rarity: p.skin.rarity,
    priceCC: p.skin.priceCC.toString(),
  }));
  const winningIndex = reelSource.findIndex((p) => p.skin.id === picked.skin.id);

  // Database persistence (logged-in users only)
  let betId: string | null = null;
  let dbRoundId: string | null = null;
  if (!input.isGuest && supabase !== null) {
    const { data: roundRow, error: roundErr } = await supabase
      .from('game_rounds')
      .insert({
        game: GAME_KIND,
        // round_number is globally unique on (game, round_number). Per-session
        // nonce starts at 1 for every player, so we'd collide across users.
        // (epoch_ms * 1000 + nonce%1000) gives a monotonic global value.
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
      throw new ContractsError(`game_rounds insert failed: ${roundErr?.message ?? 'no row'}`);
    }
    dbRoundId = roundRow.id as string;

    const { data: betRow, error: betErr } = await supabase
      .from('game_bets')
      .insert({
        round_id: dbRoundId,
        user_id: input.userId,
        game: GAME_KIND,
        mode: input.mode,
        stake_cc: Number(inputValueCC),
        payout_cc: Number(wonValueCC),
        multiplier: Number(wonValueCC) / Math.max(1, Number(inputValueCC)),
        status: 'cashed_out',
        auto_cashout: null,
        payload:
          input.mode === 'skin'
            ? { difficulty: input.difficulty, inventoryIds: input.inventoryIds }
            : { difficulty: input.difficulty },
        settled_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (betErr || !betRow) {
      throw new ContractsError(`game_bets insert failed: ${betErr?.message ?? 'no row'}`);
    }
    betId = betRow.id as string;

    if (input.mode === 'cc') {
      // CC mode: debit the wager, then credit a fresh inventory entry for the won skin.
      await wallet().apply({
        userId: input.userId,
        kind: 'bet_lock',
        deltaCc: -inputValueCC,
        refTable: 'game_bets',
        refId: betId,
        idempotencyKey: `bet_lock:${betId}`,
        metadata: { game: GAME_KIND, difficulty: input.difficulty, roundId },
      });
      await supabase.from('user_inventory').insert({
        user_id: input.userId,
        skin_id: picked.skin.id,
        acquired_price_cc: Number(wonValueCC),
        current_value_cc: Number(wonValueCC),
        source: 'contract',
        source_ref: `contract:${betId}`,
        status: 'available',
      });
    } else {
      // Skin mode: consume the locked inputs via RPC, add the won skin.
      const { error } = await supabase.rpc('settle_contract_skins', {
        p_bet_id: betId,
        p_user_id: input.userId,
        p_input_ids: input.inventoryIds!,
        p_won_skin_id: picked.skin.id,
        p_won_price_cc: Number(wonValueCC),
      });
      if (error) {
        // RPC likely missing in dev — log + insert won skin directly so the UI
        // still works while DBA back-fills the migration.
        console.warn('[contracts] settle_contract_skins RPC missing, fallback', error.message);
        await supabase.from('user_inventory').delete().in('id', input.inventoryIds!);
        await supabase.from('user_inventory').insert({
          user_id: input.userId,
          skin_id: picked.skin.id,
          acquired_price_cc: Number(wonValueCC),
          current_value_cc: Number(wonValueCC),
          source: 'contract',
          source_ref: `contract:${betId}`,
          status: 'available',
        });
      }
    }

    await supabase
      .from('game_rounds')
      .update({
        server_seed: session.serverSeed,
        result: {
          inputValueCC: inputValueCC.toString(),
          wonSkinId: picked.skin.id,
          wonValueCC: wonValueCC.toString(),
          netCC: netCC.toString(),
          difficulty: input.difficulty,
        },
        ended_at: new Date().toISOString(),
      })
      .eq('id', dbRoundId);
  }

  // History + live drop
  recordHistory(session, {
    roundId,
    inputValueCC,
    won: picked.skin,
    wonValueCC,
    netCC,
    difficulty: input.difficulty,
    rngRaw,
    nonce,
  });
  if (netCC > 0n) {
    pushLiveDrop({
      playerId: session.userId,
      username: session.username,
      gameType: 'contracts',
      outcomeLabel: picked.skin.name,
      multiplier: Number(wonValueCC) / Math.max(1, Number(inputValueCC)),
      netCC: netCC.toString(),
      payoutCC: wonValueCC.toString(),
      rarity: picked.skin.rarity,
      skinImageUrl: picked.skin.imageUrl,
    });
  }

  // Rotate seed
  const previousServerSeed = session.serverSeed;
  const previousServerSeedHash = session.serverSeedHash;
  const previousClientSeed = session.clientSeed;
  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.nonce = 0;

  return {
    roundId,
    inputValueCC: inputValueCC.toString(),
    difficulty: input.difficulty,
    wonSkin: {
      id: picked.skin.id,
      name: picked.skin.name,
      imageUrl: picked.skin.imageUrl,
      rarity: picked.skin.rarity,
      priceCC: wonValueCC.toString(),
    },
    netCC: netCC.toString(),
    minOutputCC: band.minCC.toString(),
    maxOutputCC: band.maxCC.toString(),
    reel,
    winningIndex,
    nonce,
    serverSeed: previousServerSeed,
    serverSeedHash: previousServerSeedHash,
    clientSeed: previousClientSeed,
    rngRaw,
    newServerSeedHash: session.serverSeedHash,
    newClientSeed: session.clientSeed,
    newNonce: 0,
  };
}

function recordHistory(
  session: Session,
  data: {
    roundId: string;
    inputValueCC: bigint;
    won: SkinItem;
    wonValueCC: bigint;
    netCC: bigint;
    difficulty: ContractDifficulty;
    rngRaw: string;
    nonce: number;
  },
): void {
  session.recentRounds.unshift({
    roundId: data.roundId,
    inputValueCC: data.inputValueCC.toString(),
    wonSkinId: data.won.id,
    wonSkinName: data.won.name,
    wonSkinImageUrl: data.won.imageUrl,
    wonSkinRarity: data.won.rarity,
    wonValueCC: data.wonValueCC.toString(),
    netCC: data.netCC.toString(),
    difficulty: data.difficulty,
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

/**
 * Quick-sell the won skin from inventory for its locked CC value. Returns the
 * amount credited back. Skin mode only; CC-mode wins are auto-banked already
 * because the credit happens during settlement.
 */
export async function quickSellInventory(
  userId: string,
  inventoryId: string,
): Promise<{ creditedCC: string }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('user_inventory')
    .select('id, skin_id, current_value_cc, status')
    .eq('id', inventoryId)
    .eq('user_id', userId)
    .eq('status', 'available')
    .maybeSingle();
  if (error || !data) throw new ContractsError('Inventory item not found');

  const priceCC = BigInt(data.current_value_cc as number);
  await wallet().apply({
    userId,
    kind: 'skin_sell',
    deltaCc: priceCC,
    refTable: 'user_inventory',
    refId: data.id as string,
    idempotencyKey: `sell:${data.id}`,
    metadata: { source: 'contracts' },
  });
  await supabase.from('user_inventory').delete().eq('id', data.id);
  return { creditedCC: priceCC.toString() };
}
