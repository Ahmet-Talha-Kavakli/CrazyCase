import 'server-only';
import {
  MINES_GRID_SIZES,
  MINES_MIN_MINES,
  floorMultiplier,
  maxMinesFor,
  maxMultiplier,
  minesLayout,
  minesMultiplier,
  tileCount,
  type MinesGridSize,
} from '@crazycase/game-mines';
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
 * Server-side Mines room. Unlike crash/roulette, mines is *per-player*: each
 * user runs their own independent round (Stake / Roobet model). There is no
 * global tick loop — the lifecycle is driven entirely by the player's clicks.
 *
 * Sessions are keyed by `userId` and persist across rounds, holding the active
 * server seed (revealed only after a round settles) and an incrementing nonce.
 *
 * Round lifecycle:
 *   start  → server precomputes mine layout, locks the wager via wallet/skins
 *   reveal → server confirms tile is safe/mine; multiplier ticks up on safe picks
 *   bust    → all mines revealed, payout = 0, seed revealed
 *   cashout → payout = bet × current multiplier, seed revealed
 *
 * Guest mode skips all DB writes — pure in-memory play for users without a
 * signed-in wallet.
 */

const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle
const MAX_ROUNDS_PER_SESSION = 60;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const GAME_KIND = 'mines' as const;

export type BetMode = 'cc' | 'skin';

interface ActiveRound {
  roundId: string;
  /** game_bets.id — uuid. Null in guest mode. */
  betId: string | null;
  /** game_rounds.id — uuid. Null in guest mode. */
  dbRoundId: string | null;
  nonce: number;
  mode: BetMode;
  betCC: bigint;
  gridSize: MinesGridSize;
  mineCount: number;
  mines: number[];
  revealed: number[];
  busted: boolean;
  cashedOut: boolean;
  settled: boolean;
  payoutCC: bigint;
  finalMultiplier: number;
  rngRaw: string;
  startedAt: number;
  endedAt: number | null;
  sourceInventoryId: string | null;
  wonSkin: CreditedSkin | null;
}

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
  rounds: Map<string, ActiveRound>;
  recentRounds: SettledRound[];
}

export interface SettledRound {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  gridSize: MinesGridSize;
  mineCount: number;
  safeReveals: number;
  busted: boolean;
  cashedOut: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  mines: number[];
  revealed: number[];
  endedAt: number;
}

const SESSIONS = new Map<string, Session>();

const globalForSessions = globalThis as unknown as { __minesSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__minesSessions === undefined) {
    globalForSessions.__minesSessions = SESSIONS;
  }
  return globalForSessions.__minesSessions;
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

export class MinesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MinesError';
  }
}

// ---------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------

export interface SessionPublic {
  userId: string;
  username: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  hasActiveRound: boolean;
  activeRound: ActiveRoundPublic | null;
}

export interface ActiveRoundPublic {
  roundId: string;
  betCC: string;
  gridSize: MinesGridSize;
  mineCount: number;
  mode: BetMode;
  revealed: number[];
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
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
    existing.username = opts.username; // keep username fresh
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
    rounds: new Map(),
    recentRounds: [],
  };
  store().set(opts.userId, session);
  return publicSession(session);
}

export async function rotateSeeds(
  userId: string,
  clientSeed?: string,
  options: { force?: boolean } = {},
): Promise<SessionPublic> {
  const session = store().get(userId);
  if (!session) throw new MinesError('Session not found');
  if (!options.force && hasUnsettledRound(session)) {
    throw new MinesError('Finish the current round before rotating seeds');
  }
  touch(session);
  // Force-rotate path: drop any stale active round (page reload mid-round, etc.)
  if (options.force) {
    for (const r of session.rounds.values()) {
      if (!r.settled) {
        r.settled = true;
        r.endedAt = Date.now();
        r.busted = false;
        r.cashedOut = false;
      }
    }
  }
  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.clientSeed = sanitiseClientSeed(clientSeed) ?? defaultClientSeed();
  session.nonce = 0;
  return publicSession(session);
}

function publicSession(s: Session): SessionPublic {
  const active = activeRound(s);
  return {
    userId: s.userId,
    username: s.username,
    serverSeedHash: s.serverSeedHash,
    clientSeed: s.clientSeed,
    nonce: s.nonce,
    hasActiveRound: active !== null,
    activeRound: active ? snapshotActive(s, active) : null,
  };
}

function activeRound(s: Session): ActiveRound | null {
  for (const r of s.rounds.values()) {
    if (!r.settled) return r;
  }
  return null;
}

function hasUnsettledRound(s: Session): boolean {
  return activeRound(s) !== null;
}

function snapshotActive(_s: Session, round: ActiveRound): ActiveRoundPublic {
  const safeCount = round.revealed.length;
  const current = floorMultiplier(minesMultiplier(safeCount, round.mineCount, round.gridSize));
  const remainingSafe = tileCount(round.gridSize) - round.mineCount - safeCount;
  const next =
    remainingSafe > 0
      ? floorMultiplier(minesMultiplier(safeCount + 1, round.mineCount, round.gridSize))
      : null;
  return {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    gridSize: round.gridSize,
    mineCount: round.mineCount,
    mode: round.mode,
    revealed: [...round.revealed],
    currentMultiplier: current,
    nextMultiplier: next,
    maxMultiplier: maxMultiplier(round.mineCount, round.gridSize),
  };
}

function defaultClientSeed(): string {
  // 8 random hex bytes — short enough to display, long enough to be unguessable.
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitiseClientSeed(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim().slice(0, 64);
  if (trimmed.length < 4) return null;
  // Only allow alphanumerics + a handful of punctuation. Keeps the value safe
  // to render and stops users from injecting whitespace tricks.
  return /^[A-Za-z0-9_\-:.]+$/.test(trimmed) ? trimmed : null;
}

// ---------------------------------------------------------------------------
// Round: start
// ---------------------------------------------------------------------------

export interface StartRoundInput {
  userId: string;
  username: string;
  isGuest: boolean;
  mode: BetMode;
  betCC: bigint;
  gridSize: MinesGridSize;
  mineCount: number;
  /** Skin mode only: single inventory row id used as the stake. */
  sourceInventoryId?: string;
}

export interface StartRoundResult {
  roundId: string;
  gridSize: MinesGridSize;
  mineCount: number;
  mode: BetMode;
  betCC: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  maxMultiplier: number;
  currentMultiplier: number;
  nextMultiplier: number;
}

export async function startRound(input: StartRoundInput): Promise<StartRoundResult> {
  if (!(MINES_GRID_SIZES as readonly number[]).includes(input.gridSize)) {
    throw new MinesError(`gridSize must be one of ${MINES_GRID_SIZES.join(', ')}`);
  }
  const maxMines = maxMinesFor(input.gridSize);
  if (
    !Number.isInteger(input.mineCount) ||
    input.mineCount < MINES_MIN_MINES ||
    input.mineCount > maxMines
  ) {
    throw new MinesError(
      `mineCount must be between ${MINES_MIN_MINES} and ${maxMines} for ${input.gridSize}×${input.gridSize}`,
    );
  }
  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new MinesError('Minimum bet is $0.10');
    if (input.betCC > MAX_BET_CC) throw new MinesError('Bet exceeds maximum');
  } else if (!input.sourceInventoryId) {
    throw new MinesError('Skin bet requires a source inventory item');
  }
  if (input.isGuest && input.mode === 'skin') {
    throw new MinesError('Sign in to bet with skins');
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

  if (hasUnsettledRound(session)) {
    throw new MinesError('Finish the current round before starting a new one');
  }

  // Trim history to keep memory bounded.
  if (session.recentRounds.length > MAX_ROUNDS_PER_SESSION) {
    session.recentRounds.length = MAX_ROUNDS_PER_SESSION;
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${input.userId.slice(0, 8)}-${nonce}-${Date.now().toString(36)}`;
  const rngRaw = await computeHMAC(session.serverSeed, session.clientSeed, nonce);
  const mines = minesLayout(rngRaw, input.mineCount, input.gridSize);

  let stakeCC: bigint = input.betCC;
  let betId: string | null = null;
  let dbRoundId: string | null = null;
  let sourceInventoryId: string | null = null;

  if (!input.isGuest) {
    const supabase = getSupabaseAdmin();
    // round_number is globally-unique across all players of a given game,
    // so we can't use the per-session nonce. Use (epoch_ms * 1000 + nonce%1000)
    // to stay monotonic and effectively collision-free.
    const globalRoundNumber = Date.now() * 1000 + (nonce % 1000);
    const { data: roundRow, error: roundErr } = await supabase
      .from('game_rounds')
      .insert({
        game: GAME_KIND,
        round_number: globalRoundNumber,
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
      throw new MinesError(`game_rounds insert failed: ${roundErr?.message ?? 'no row'}`);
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
        throw new MinesError('Kaynak skin değeri minimum bahisin altında');
      }
      if (src.valueCC > MAX_BET_CC) {
        throw new MinesError('Kaynak skin değeri maksimum bahisi aşıyor');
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
            ? {
                gridSize: input.gridSize,
                mineCount: input.mineCount,
                sourceInventoryId: input.sourceInventoryId,
              }
            : { gridSize: input.gridSize, mineCount: input.mineCount },
        settled_at: null,
      })
      .select('id')
      .single();
    if (betErr || !betRow) {
      throw new MinesError(`game_bets insert failed: ${betErr?.message ?? 'no row'}`);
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
          metadata: {
            game: GAME_KIND,
            roundId,
            gridSize: input.gridSize,
            mineCount: input.mineCount,
          },
        });
        stakeCC = input.betCC;
      } else {
        await consumeSourceSkin(input.userId, input.sourceInventoryId!, `mines:${betId}`);
        sourceInventoryId = input.sourceInventoryId!;
      }
    } catch (err) {
      await supabase.from('game_bets').delete().eq('id', betId);
      await supabase.from('game_rounds').delete().eq('id', dbRoundId);
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  const round: ActiveRound = {
    roundId,
    betId,
    dbRoundId,
    nonce,
    mode: input.mode,
    betCC: stakeCC,
    gridSize: input.gridSize,
    mineCount: input.mineCount,
    mines,
    revealed: [],
    busted: false,
    cashedOut: false,
    settled: false,
    payoutCC: 0n,
    finalMultiplier: 0,
    rngRaw,
    startedAt: Date.now(),
    endedAt: null,
    sourceInventoryId,
    wonSkin: null,
  };
  session.rounds.set(roundId, round);

  const mc = input.mineCount;
  const gs = input.gridSize;
  return {
    roundId,
    gridSize: gs,
    mineCount: mc,
    mode: input.mode,
    betCC: stakeCC.toString(),
    nonce,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    maxMultiplier: maxMultiplier(mc, gs),
    currentMultiplier: 1.0,
    nextMultiplier: floorMultiplier(minesMultiplier(1, mc, gs)),
  };
}

// ---------------------------------------------------------------------------
// Round: reveal
// ---------------------------------------------------------------------------

export interface RevealInput {
  userId: string;
  roundId: string;
  tileIndex: number;
}

export interface RevealResult {
  roundId: string;
  tileIndex: number;
  isMine: boolean;
  busted: boolean;
  revealed: number[];
  safeReveals: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  potentialPayoutCC: string;
  /** Set only on bust — full mine layout for animation + proof reveal. */
  mines: number[] | null;
  serverSeed: string | null;
  clientSeed: string | null;
  rngRaw: string | null;
  nonce: number | null;
  /** Set when the last safe tile is revealed — server auto-cashes out. */
  autoCashout: CashoutResult | null;
}

export async function revealTile(input: RevealInput): Promise<RevealResult> {
  const session = store().get(input.userId);
  if (!session) throw new MinesError('Session not found');
  touch(session);

  const round = session.rounds.get(input.roundId);
  if (!round) throw new MinesError('Round not found');
  if (round.settled) throw new MinesError('Round already settled');

  const tile = input.tileIndex;
  const T = tileCount(round.gridSize);
  if (!Number.isInteger(tile) || tile < 0 || tile >= T) {
    throw new MinesError('tileIndex out of range');
  }
  if (round.revealed.includes(tile)) {
    throw new MinesError('Tile already revealed');
  }
  if (round.revealed.length >= T - round.mineCount) {
    throw new MinesError('All safe tiles already revealed — cash out');
  }

  const isMine = round.mines.includes(tile);
  round.revealed.push(tile);

  if (isMine) {
    round.busted = true;
    round.settled = true;
    round.endedAt = Date.now();
    round.finalMultiplier = 0;
    round.payoutCC = 0n;
    await settleBust(session, round);
  }

  const safeReveals = round.busted ? round.revealed.length - 1 : round.revealed.length;
  const current = round.busted
    ? 0
    : floorMultiplier(minesMultiplier(safeReveals, round.mineCount, round.gridSize));
  const remainingSafe = T - round.mineCount - safeReveals;
  const next =
    !round.busted && remainingSafe > 0
      ? floorMultiplier(minesMultiplier(safeReveals + 1, round.mineCount, round.gridSize))
      : null;
  const potential = round.busted
    ? '0'
    : ((round.betCC * BigInt(Math.round(current * 100))) / 100n).toString();

  // Auto-cashout: tüm safe tile'lar açıldığında round'u otomatik kapat.
  // Kullanıcı manuel "Çek" basmak zorunda kalmasın — zaten max kazançta.
  let autoCashout: CashoutResult | null = null;
  if (!round.busted && remainingSafe === 0) {
    autoCashout = await cashoutRound({ userId: input.userId, roundId: round.roundId });
  }

  return {
    roundId: round.roundId,
    tileIndex: tile,
    isMine,
    busted: round.busted,
    revealed: [...round.revealed],
    safeReveals,
    currentMultiplier: current,
    nextMultiplier: next,
    maxMultiplier: maxMultiplier(round.mineCount, round.gridSize),
    potentialPayoutCC: potential,
    mines: round.busted ? [...round.mines] : null,
    serverSeed: round.busted ? session.serverSeed : null,
    clientSeed: round.busted ? session.clientSeed : null,
    rngRaw: round.busted ? round.rngRaw : null,
    nonce: round.busted ? round.nonce : null,
    autoCashout,
  };
}

// ---------------------------------------------------------------------------
// Round: cashout
// ---------------------------------------------------------------------------

export interface CashoutInput {
  userId: string;
  roundId: string;
}

export interface CashoutResult {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  safeReveals: number;
  gridSize: MinesGridSize;
  mineCount: number;
  mines: number[];
  revealed: number[];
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
  rngRaw: string;
  nonce: number;
  newServerSeedHash: string;
  newClientSeed: string;
  newNonce: number;
}

export async function cashoutRound(input: CashoutInput): Promise<CashoutResult> {
  const session = store().get(input.userId);
  if (!session) throw new MinesError('Session not found');
  touch(session);

  const round = session.rounds.get(input.roundId);
  if (!round) throw new MinesError('Round not found');
  if (round.settled) throw new MinesError('Round already settled');
  if (round.revealed.length === 0) {
    throw new MinesError('Reveal at least one tile before cashing out');
  }

  const safeCount = round.revealed.length;
  const multiplier = floorMultiplier(
    minesMultiplier(safeCount, round.mineCount, round.gridSize),
  );
  const payoutCC = (round.betCC * BigInt(Math.round(multiplier * 100))) / 100n;

  round.cashedOut = true;
  round.settled = true;
  round.endedAt = Date.now();
  round.finalMultiplier = multiplier;
  round.payoutCC = payoutCC;

  await settleWin(session, round, multiplier, payoutCC);

  // Rotate the server seed for the *next* round — keeps every new round under
  // a fresh commit. Existing nonce continues incrementing so the verifier still
  // sees a continuous ledger per (serverSeed, clientSeed) window.
  const previousServerSeed = session.serverSeed;
  const previousServerSeedHash = session.serverSeedHash;
  const previousClientSeed = session.clientSeed;
  const previousNonce = round.nonce;
  const previousRngRaw = round.rngRaw;

  session.serverSeed = await createServerSeed();
  session.serverSeedHash = await hashServerSeed(session.serverSeed);
  session.nonce = 0;

  return {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    payoutCC: payoutCC.toString(),
    multiplier,
    safeReveals: safeCount,
    gridSize: round.gridSize,
    mineCount: round.mineCount,
    mines: [...round.mines],
    revealed: [...round.revealed],
    wonSkin: round.wonSkin === null
      ? null
      : {
          id: round.wonSkin.id,
          inventoryId: round.wonSkin.inventoryId,
          name: round.wonSkin.name,
          imageUrl: round.wonSkin.imageUrl,
          rarity: round.wonSkin.rarity,
          priceCC: round.wonSkin.priceCC.toString(),
        },
    serverSeed: previousServerSeed,
    serverSeedHash: previousServerSeedHash,
    clientSeed: previousClientSeed,
    rngRaw: previousRngRaw,
    nonce: previousNonce,
    newServerSeedHash: session.serverSeedHash,
    newClientSeed: session.clientSeed,
    newNonce: 0,
  };
}

// ---------------------------------------------------------------------------
// Settlement helpers
// ---------------------------------------------------------------------------

async function settleWin(
  session: Session,
  round: ActiveRound,
  multiplier: number,
  payoutCC: bigint,
): Promise<void> {
  recordHistory(session, round);
  pushLiveDrop({
    playerId: session.userId,
    username: session.username,
    gameType: 'mines',
    outcomeLabel: `${multiplier.toFixed(2)}×`,
    multiplier,
    netCC: (payoutCC - round.betCC).toString(),
    payoutCC: payoutCC.toString(),
  });

  if (session.isGuest || round.betId === null || round.dbRoundId === null) return;

  const supabase = getSupabaseAdmin();

  const { error: betErr } = await supabase
    .from('game_bets')
    .update({
      status: 'cashed_out',
      payout_cc: Number(payoutCC),
      multiplier,
      settled_at: new Date().toISOString(),
    })
    .eq('id', round.betId);
  if (betErr) throw new MinesError(`game_bets win update failed: ${betErr.message}`);

  if (round.mode === 'cc') {
    await wallet().apply({
      userId: session.userId,
      kind: 'bet_settle_win',
      deltaCc: payoutCC,
      refTable: 'game_bets',
      refId: round.betId,
      idempotencyKey: `win:${round.betId}`,
      metadata: {
        game: GAME_KIND,
        multiplier,
        gridSize: round.gridSize,
        mineCount: round.mineCount,
      },
    });
  } else {
    round.wonSkin = await creditRandomSkinForPayout(
      session.userId,
      payoutCC,
      'mines',
      `mines:${round.betId}`,
    );
  }

  await finaliseRoundRow(round, session, /* won */ true);
}

async function settleBust(session: Session, round: ActiveRound): Promise<void> {
  recordHistory(session, round);

  if (session.isGuest || round.betId === null || round.dbRoundId === null) return;

  const supabase = getSupabaseAdmin();

  const { error: betErr } = await supabase
    .from('game_bets')
    .update({
      status: 'lost',
      payout_cc: 0,
      multiplier: null,
      settled_at: new Date().toISOString(),
    })
    .eq('id', round.betId);
  if (betErr) throw new MinesError(`game_bets loss update failed: ${betErr.message}`);

  // Skin-mode loss: source already DELETEd during stake; nothing to do.

  await finaliseRoundRow(round, session, /* won */ false);
}

async function finaliseRoundRow(
  round: ActiveRound,
  session: Session,
  won: boolean,
): Promise<void> {
  if (round.dbRoundId === null) return;
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('game_rounds')
    .update({
      server_seed: session.serverSeed,
      result: {
        gridSize: round.gridSize,
        mineCount: round.mineCount,
        mines: round.mines,
        revealed: round.revealed,
        busted: round.busted,
        cashedOut: round.cashedOut,
        multiplier: round.finalMultiplier,
        payoutCC: round.payoutCC.toString(),
        won,
      },
      ended_at: new Date().toISOString(),
    })
    .eq('id', round.dbRoundId);
  if (error) throw new MinesError(`game_rounds finalise failed: ${error.message}`);
}

function recordHistory(session: Session, round: ActiveRound): void {
  const entry: SettledRound = {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    payoutCC: round.payoutCC.toString(),
    multiplier: round.finalMultiplier,
    gridSize: round.gridSize,
    mineCount: round.mineCount,
    safeReveals: round.busted ? round.revealed.length - 1 : round.revealed.length,
    busted: round.busted,
    cashedOut: round.cashedOut,
    serverSeed: session.serverSeed,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    nonce: round.nonce,
    rngRaw: round.rngRaw,
    mines: [...round.mines],
    revealed: [...round.revealed],
    endedAt: round.endedAt ?? Date.now(),
  };
  session.recentRounds.unshift(entry);
  if (session.recentRounds.length > MAX_ROUNDS_PER_SESSION) {
    session.recentRounds.length = MAX_ROUNDS_PER_SESSION;
  }
}

// ---------------------------------------------------------------------------
// Read-only queries
// ---------------------------------------------------------------------------

export function getRecentRounds(userId: string, limit: number = 20): SettledRound[] {
  const session = store().get(userId);
  if (!session) return [];
  return session.recentRounds.slice(0, Math.max(0, Math.min(limit, MAX_ROUNDS_PER_SESSION)));
}

export const TIMINGS = {
  tileRevealAnimMs: 280,
  bustRevealStaggerMs: 50,
  cashoutCelebrationMs: 1800,
} as const;
