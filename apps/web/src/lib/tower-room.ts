import 'server-only';
import {
  TOWER_DIFFICULTIES,
  TOWER_DIFFICULTY_CONFIG,
  TOWER_HEIGHT,
  floorMultiplier,
  maxMultiplier,
  towerLayout,
  towerMultiplier,
  type TowerDifficulty,
} from '@crazycase/game-tower';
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
 * Per-player Tower room. Same per-user session model as mines: each player runs
 * their own private round driven by clicks. The server precomputes the trap
 * column for every row at start time and only reveals the trap column on bust
 * (or, in the public snapshot, only the row the player just picked).
 */

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_ROUNDS_PER_SESSION = 60;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const GAME_KIND = 'tower' as const;

export type BetMode = 'cc' | 'skin';

interface ActiveRound {
  roundId: string;
  betId: string | null;
  dbRoundId: string | null;
  nonce: number;
  mode: BetMode;
  betCC: bigint;
  difficulty: TowerDifficulty;
  /** Trap column per row (length = TOWER_HEIGHT). */
  traps: number[];
  /** Player picks per row in click order. */
  picks: number[];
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
  difficulty: TowerDifficulty;
  safeRows: number;
  busted: boolean;
  cashedOut: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  traps: number[];
  picks: number[];
  endedAt: number;
}

const SESSIONS = new Map<string, Session>();
const globalForSessions = globalThis as unknown as { __towerSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__towerSessions === undefined) {
    globalForSessions.__towerSessions = SESSIONS;
  }
  return globalForSessions.__towerSessions;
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

export class TowerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TowerError';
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
  difficulty: TowerDifficulty;
  mode: BetMode;
  picks: number[];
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
  if (!session) throw new TowerError('Session not found');
  if (!options.force && hasUnsettledRound(session)) {
    throw new TowerError('Finish the current round before rotating seeds');
  }
  touch(session);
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
    activeRound: active ? snapshotActive(active) : null,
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

function snapshotActive(round: ActiveRound): ActiveRoundPublic {
  const safeRows = round.picks.length;
  const current = floorMultiplier(towerMultiplier(safeRows, round.difficulty));
  const next =
    safeRows < TOWER_HEIGHT
      ? floorMultiplier(towerMultiplier(safeRows + 1, round.difficulty))
      : null;
  return {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    difficulty: round.difficulty,
    mode: round.mode,
    picks: [...round.picks],
    currentMultiplier: current,
    nextMultiplier: next,
    maxMultiplier: maxMultiplier(round.difficulty),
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
// Round: start
// ---------------------------------------------------------------------------

export interface StartRoundInput {
  userId: string;
  username: string;
  isGuest: boolean;
  mode: BetMode;
  betCC: bigint;
  difficulty: TowerDifficulty;
  /** Skin mode only: single inventory row id used as the stake. */
  sourceInventoryId?: string;
}

export interface StartRoundResult {
  roundId: string;
  difficulty: TowerDifficulty;
  mode: BetMode;
  betCC: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  width: number;
  height: number;
  maxMultiplier: number;
  currentMultiplier: number;
  nextMultiplier: number;
}

export async function startRound(input: StartRoundInput): Promise<StartRoundResult> {
  if (!(TOWER_DIFFICULTIES as readonly string[]).includes(input.difficulty)) {
    throw new TowerError(`difficulty must be one of ${TOWER_DIFFICULTIES.join(', ')}`);
  }
  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new TowerError('Minimum bet is $0.10');
    if (input.betCC > MAX_BET_CC) throw new TowerError('Bet exceeds maximum');
  } else if (!input.sourceInventoryId) {
    throw new TowerError('Skin bet requires a source inventory item');
  }
  if (input.isGuest && input.mode === 'skin') {
    throw new TowerError('Sign in to bet with skins');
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
    throw new TowerError('Finish the current round before starting a new one');
  }

  if (session.recentRounds.length > MAX_ROUNDS_PER_SESSION) {
    session.recentRounds.length = MAX_ROUNDS_PER_SESSION;
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${input.userId.slice(0, 8)}-${nonce}-${Date.now().toString(36)}`;
  const rngRaw = await computeHMAC(session.serverSeed, session.clientSeed, nonce);
  const traps = towerLayout(rngRaw, input.difficulty);

  let stakeCC: bigint = input.betCC;
  let betId: string | null = null;
  let dbRoundId: string | null = null;
  let sourceInventoryId: string | null = null;

  if (!input.isGuest) {
    const supabase = getSupabaseAdmin();
    const { data: roundRow, error: roundErr } = await supabase
      .from('game_rounds')
      .insert({
        game: GAME_KIND,
        // Globally-unique across all players; per-session nonce çakışıyor.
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
      throw new TowerError(`game_rounds insert failed: ${roundErr?.message ?? 'no row'}`);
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
        throw new TowerError('Kaynak skin değeri minimum bahisin altında');
      }
      if (src.valueCC > MAX_BET_CC) {
        throw new TowerError('Kaynak skin değeri maksimum bahisi aşıyor');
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
            ? { difficulty: input.difficulty, sourceInventoryId: input.sourceInventoryId }
            : { difficulty: input.difficulty },
        settled_at: null,
      })
      .select('id')
      .single();
    if (betErr || !betRow) {
      throw new TowerError(`game_bets insert failed: ${betErr?.message ?? 'no row'}`);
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
          metadata: { game: GAME_KIND, roundId, difficulty: input.difficulty },
        });
        stakeCC = input.betCC;
      } else {
        await consumeSourceSkin(input.userId, input.sourceInventoryId!, `tower:${betId}`);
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
    difficulty: input.difficulty,
    traps,
    picks: [],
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

  const width = TOWER_DIFFICULTY_CONFIG[input.difficulty].width;
  return {
    roundId,
    difficulty: input.difficulty,
    mode: input.mode,
    betCC: stakeCC.toString(),
    nonce,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    width,
    height: TOWER_HEIGHT,
    maxMultiplier: maxMultiplier(input.difficulty),
    currentMultiplier: 1.0,
    nextMultiplier: floorMultiplier(towerMultiplier(1, input.difficulty)),
  };
}

// ---------------------------------------------------------------------------
// Round: reveal (pick a tile in the current row)
// ---------------------------------------------------------------------------

export interface RevealInput {
  userId: string;
  roundId: string;
  pickIndex: number;
}

export interface RevealResult {
  roundId: string;
  rowIndex: number;
  pickIndex: number;
  isTrap: boolean;
  busted: boolean;
  picks: number[];
  safeRows: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  potentialPayoutCC: string;
  /** Trap column for the row just picked. Always revealed (lets client paint
   *  the chosen column either green or red without leaking other rows). */
  rowTrap: number;
  /** Full trap layout — only present on bust. */
  traps: number[] | null;
  serverSeed: string | null;
  clientSeed: string | null;
  rngRaw: string | null;
  nonce: number | null;
}

export async function revealTile(input: RevealInput): Promise<RevealResult> {
  const session = store().get(input.userId);
  if (!session) throw new TowerError('Session not found');
  touch(session);

  const round = session.rounds.get(input.roundId);
  if (!round) throw new TowerError('Round not found');
  if (round.settled) throw new TowerError('Round already settled');

  const rowIndex = round.picks.length;
  if (rowIndex >= TOWER_HEIGHT) {
    throw new TowerError('Tower already cleared — cash out');
  }

  const width = TOWER_DIFFICULTY_CONFIG[round.difficulty].width;
  if (!Number.isInteger(input.pickIndex) || input.pickIndex < 0 || input.pickIndex >= width) {
    throw new TowerError('pickIndex out of range');
  }

  const rowTrap = round.traps[rowIndex]!;
  const isTrap = input.pickIndex === rowTrap;
  round.picks.push(input.pickIndex);

  if (isTrap) {
    round.busted = true;
    round.settled = true;
    round.endedAt = Date.now();
    round.finalMultiplier = 0;
    round.payoutCC = 0n;
    await settleBust(session, round);
  }

  const safeRows = round.busted ? round.picks.length - 1 : round.picks.length;
  const current = round.busted
    ? 0
    : floorMultiplier(towerMultiplier(safeRows, round.difficulty));
  const next =
    !round.busted && safeRows < TOWER_HEIGHT
      ? floorMultiplier(towerMultiplier(safeRows + 1, round.difficulty))
      : null;
  const potential = round.busted
    ? '0'
    : ((round.betCC * BigInt(Math.round(current * 100))) / 100n).toString();

  return {
    roundId: round.roundId,
    rowIndex,
    pickIndex: input.pickIndex,
    isTrap,
    busted: round.busted,
    picks: [...round.picks],
    safeRows,
    currentMultiplier: current,
    nextMultiplier: next,
    maxMultiplier: maxMultiplier(round.difficulty),
    potentialPayoutCC: potential,
    rowTrap,
    traps: round.busted ? [...round.traps] : null,
    serverSeed: round.busted ? session.serverSeed : null,
    clientSeed: round.busted ? session.clientSeed : null,
    rngRaw: round.busted ? round.rngRaw : null,
    nonce: round.busted ? round.nonce : null,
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
  safeRows: number;
  difficulty: TowerDifficulty;
  traps: number[];
  picks: number[];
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
  if (!session) throw new TowerError('Session not found');
  touch(session);

  const round = session.rounds.get(input.roundId);
  if (!round) throw new TowerError('Round not found');
  if (round.settled) throw new TowerError('Round already settled');
  if (round.picks.length === 0) {
    throw new TowerError('Climb at least one row before cashing out');
  }

  const safeRows = round.picks.length;
  const multiplier = floorMultiplier(towerMultiplier(safeRows, round.difficulty));
  const payoutCC = (round.betCC * BigInt(Math.round(multiplier * 100))) / 100n;

  round.cashedOut = true;
  round.settled = true;
  round.endedAt = Date.now();
  round.finalMultiplier = multiplier;
  round.payoutCC = payoutCC;

  await settleWin(session, round, multiplier, payoutCC);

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
    safeRows,
    difficulty: round.difficulty,
    traps: [...round.traps],
    picks: [...round.picks],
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
// Settlement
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
    gameType: 'tower',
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
  if (betErr) throw new TowerError(`game_bets win update failed: ${betErr.message}`);

  if (round.mode === 'cc') {
    await wallet().apply({
      userId: session.userId,
      kind: 'bet_settle_win',
      deltaCc: payoutCC,
      refTable: 'game_bets',
      refId: round.betId,
      idempotencyKey: `win:${round.betId}`,
      metadata: { game: GAME_KIND, multiplier, difficulty: round.difficulty },
    });
  } else {
    round.wonSkin = await creditRandomSkinForPayout(
      session.userId,
      payoutCC,
      'tower',
      `tower:${round.betId}`,
    );
  }

  await finaliseRoundRow(round, session, true);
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
  if (betErr) throw new TowerError(`game_bets loss update failed: ${betErr.message}`);

  // Skin-mode loss: source already DELETEd during stake; nothing to do.
  await finaliseRoundRow(round, session, false);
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
        difficulty: round.difficulty,
        traps: round.traps,
        picks: round.picks,
        busted: round.busted,
        cashedOut: round.cashedOut,
        multiplier: round.finalMultiplier,
        payoutCC: round.payoutCC.toString(),
        won,
      },
      ended_at: new Date().toISOString(),
    })
    .eq('id', round.dbRoundId);
  if (error) throw new TowerError(`game_rounds finalise failed: ${error.message}`);
}

function recordHistory(session: Session, round: ActiveRound): void {
  const entry: SettledRound = {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    payoutCC: round.payoutCC.toString(),
    multiplier: round.finalMultiplier,
    difficulty: round.difficulty,
    safeRows: round.busted ? round.picks.length - 1 : round.picks.length,
    busted: round.busted,
    cashedOut: round.cashedOut,
    serverSeed: session.serverSeed,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    nonce: round.nonce,
    rngRaw: round.rngRaw,
    traps: [...round.traps],
    picks: [...round.picks],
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
