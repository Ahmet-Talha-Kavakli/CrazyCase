import 'server-only';
import { multiplierAt, crashMultiplier } from '@crazycase/game-crash';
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
 * ⚠️  PROD MIGRATION REQUIRED before Vercel deploy.
 *
 * This in-process singleton (setInterval + globalThis) works ONLY in a
 * long-running dev server. On Vercel serverless lambdas, setInterval is
 * killed after the request completes, and multiple lambda instances will
 * each spawn their own divergent room (different crashPoint per region).
 *
 * Migration plan: move tick loop to a Cloudflare Durable Object. Route
 * handlers stay in Next.js; they proxy bet/cashout/state to the DO over
 * fetch(). DO is the single source of truth.
 *
 * Until then, deploy ONLY to a long-running Node host (Railway, Fly.io)
 * or local dev. Do NOT deploy to Vercel.
 */

/**
 * Continuous Crash room — server-side singleton game loop, backed by Postgres.
 *
 * Production path: this module's responsibilities (phase clock, bet acceptance,
 * cashout settlement, history) move into a Cloudflare Durable Object so state
 * survives across processes and the WebSocket fan-out scales. The public API
 * (placeBet / cashout / snapshot) stays identical so the UI does not change.
 *
 * Phase loop:
 *   betting  (BETTING_DURATION_MS, ~10s)  → users may place bets (wallet/skins locked)
 *   running  (until crashPoint reached)  → multiplier visible, users may cash out
 *   crashed  (CRASHED_PAUSE_MS, ~4s)     → reveal + DB settlement + history update
 *   → next round
 *
 * DB writes are async and fired from the tick loop with `void asyncFn().catch(log)`
 * so the tick itself never blocks. A per-bet `settling` guard prevents a concurrent
 * tick from double-settling the same bet if a cashout request lands the same instant.
 */

const TICK_INTERVAL_MS = 100;
const BETTING_DURATION_MS = 10_000;
const CRASHED_PAUSE_MS = 4_000;
const SAFETY_HORIZON_SEC = 90;
const MIN_BET_CC = 10n;
const GAME_KIND = 'crash' as const;

export type Phase = 'betting' | 'running' | 'crashed';
export type BetMode = 'cc' | 'skin';

export interface Bettor {
  /** public.users.id — uuid. */
  userId: string;
  username: string;
  mode: BetMode;
  /** uuid of the row in public.game_bets — used for settlement + idempotency. */
  betId: string;
  betCC: bigint;
  autoCashout: number | undefined;
  cashedOutAt: number | null;
  payoutCC: bigint;
  /** Only populated for skin-mode bets, never exposed to other players. */
  sourceInventoryId: string | null;
  /** Count of locked skins (always 0 or 1 in the single-source pattern). */
  skinCount: number;
  /** Credited skin from the live pool, populated on win in settleWin. */
  wonSkin: CreditedSkin | null;
}

export interface BettorSerialised {
  /** Kept as `playerId` for backward compat with the existing UI. */
  playerId: string;
  userId: string;
  username: string;
  mode: BetMode;
  betCC: string;
  autoCashout: number | null;
  cashedOutAt: number | null;
  payoutCC: string;
  skinCount: number;
}

export interface HistoryEntry {
  roundId: number;
  /** uuid in public.game_rounds — null until the round has been persisted. */
  dbRoundId: string | null;
  crashPoint: number;
  revealedServerSeed: string;
  nonce: number;
}

interface RoundState {
  roundId: number;
  /** uuid in public.game_rounds, lazily created on first bet or at crash. */
  dbRoundId: string | null;
  /** Promise guarding concurrent creation of the game_rounds row. */
  dbRoundInitPromise: Promise<string> | null;
  phase: Phase;
  phaseStartedAt: number;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  crashPoint: number;
  rngRaw: string;
  bettors: Map<string, Bettor>;
  /** Bet ids currently mid-settlement — prevents double settlement. */
  settling: Set<string>;
  /** Bet ids whose terminal DB write has succeeded. */
  settled: Set<string>;
  /** True once the game_rounds row has been finalised (ended_at + seed). */
  finalised: boolean;
}

interface RoomState {
  current: RoundState | null;
  history: HistoryEntry[];
  loopHandle: ReturnType<typeof setInterval> | null;
  initialising: Promise<void> | null;
}

// Module-level singleton. In Next.js dev with HMR this can occasionally reset;
// in production we replace this entire module with a Durable Object client.
//
// ⚠️  setInterval below does NOT survive on Vercel serverless. On a serverless
// host, this singleton will be killed after each request and re-created from
// scratch on the next cold start — corrupting in-flight rounds and producing
// divergent crashPoints across regions. Deploy ONLY to a long-running Node
// host (Railway/Fly/etc.) until the tick loop is migrated to a Durable Object.
const globalForRoom = globalThis as unknown as { __crashRoom?: RoomState };

function room(): RoomState {
  if (globalForRoom.__crashRoom === undefined) {
    globalForRoom.__crashRoom = { current: null, history: [], loopHandle: null, initialising: null };
  }
  return globalForRoom.__crashRoom;
}

function wallet(): WalletService {
  return createWalletService(getSupabaseAdmin());
}

// ---------------------------------------------------------------------------
// Loop bootstrap
// ---------------------------------------------------------------------------

export async function ensureRoomRunning(): Promise<void> {
  const r = room();
  if (r.current !== null) return;
  if (r.initialising !== null) {
    await r.initialising;
    return;
  }
  r.initialising = (async () => {
    r.current = await openBettingRound(1);
    if (r.loopHandle === null) {
      r.loopHandle = setInterval(tick, TICK_INTERVAL_MS);
    }
  })();
  await r.initialising;
  r.initialising = null;
}

async function openBettingRound(roundId: number): Promise<RoundState> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const nonce = roundId;
  const clientSeed = `round-${roundId}`;
  const rngRaw = await computeHMAC(serverSeed, clientSeed, nonce);
  const crashPoint = crashMultiplier(rngRaw);

  return {
    roundId,
    dbRoundId: null,
    dbRoundInitPromise: null,
    phase: 'betting',
    phaseStartedAt: Date.now(),
    serverSeed,
    serverSeedHash,
    nonce,
    crashPoint,
    rngRaw,
    bettors: new Map(),
    settling: new Set(),
    settled: new Set(),
    finalised: false,
  };
}

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------

/**
 * Upsert the game_rounds row for the current round and cache its uuid on the
 * RoundState. Safe to call from multiple concurrent placeBet handlers — a
 * single in-flight promise is shared via `dbRoundInitPromise`.
 */
async function ensureDbRound(cur: RoundState): Promise<string> {
  if (cur.dbRoundId !== null) return cur.dbRoundId;
  if (cur.dbRoundInitPromise !== null) return cur.dbRoundInitPromise;

  cur.dbRoundInitPromise = (async () => {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('game_rounds')
      .upsert(
        {
          game: GAME_KIND,
          round_number: cur.roundId,
          server_seed_hash: cur.serverSeedHash,
          server_seed: null,
          client_seed: `round-${cur.roundId}`,
          nonce: cur.nonce,
          result: {},
          started_at: new Date(cur.phaseStartedAt).toISOString(),
          ended_at: null,
        },
        { onConflict: 'game,round_number' },
      )
      .select('id')
      .single();

    if (error || !data) {
      throw new Error(`crash-room: failed to upsert game_rounds: ${error?.message ?? 'no row'}`);
    }
    const id = data.id as string;
    cur.dbRoundId = id;
    return id;
  })();

  try {
    return await cur.dbRoundInitPromise;
  } finally {
    cur.dbRoundInitPromise = null;
  }
}

// ---------------------------------------------------------------------------
// Tick loop
// ---------------------------------------------------------------------------

function tick(): void {
  const r = room();
  if (r.current === null) return;
  const cur = r.current;
  const elapsedMs = Date.now() - cur.phaseStartedAt;

  if (cur.phase === 'betting') {
    if (elapsedMs >= BETTING_DURATION_MS) {
      cur.phase = 'running';
      cur.phaseStartedAt = Date.now();
    }
    return;
  }

  if (cur.phase === 'running') {
    const elapsedSec = elapsedMs / 1000;
    const currentMult = multiplierAt(elapsedSec);

    // Auto-cashout enforcement: bettors who set an auto target at or under the
    // current multiplier (and below crash) get settled immediately.
    for (const bettor of cur.bettors.values()) {
      if (bettor.cashedOutAt !== null) continue;
      // Boundary semantics: a user who set auto-cashout at exactly the crash
      // point (e.g. 2.00× on a 2.00× crash) MUST win — they hit the target
      // before the bust line is breached. Hence `<=` not `<`. Without this,
      // the player loses on the exact tick where their auto target lands on
      // the crash point, which is fundamentally unfair.
      if (
        bettor.autoCashout !== undefined &&
        bettor.autoCashout <= currentMult &&
        bettor.autoCashout <= cur.crashPoint
      ) {
        const mult = bettor.autoCashout;
        bettor.cashedOutAt = mult;
        bettor.payoutCC = (bettor.betCC * BigInt(Math.round(mult * 100))) / 100n;
        // Settle in DB async, guarded so a manual cashout API call can't double-run.
        if (!cur.settling.has(bettor.betId) && !cur.settled.has(bettor.betId)) {
          cur.settling.add(bettor.betId);
          const snapshotCur = cur;
          void settleWin(bettor, mult, bettor.payoutCC)
            .then(() => {
              snapshotCur.settled.add(bettor.betId);
            })
            .catch((err) => {
              console.error('[crash-room] auto-cashout settle failed', {
                betId: bettor.betId,
                err: err instanceof Error ? err.message : String(err),
              });
            })
            .finally(() => {
              snapshotCur.settling.delete(bettor.betId);
            });
        }
      }
    }

    if (currentMult >= cur.crashPoint || elapsedSec > SAFETY_HORIZON_SEC) {
      // Bust: any bettor not yet cashed out loses.
      cur.phase = 'crashed';
      cur.phaseStartedAt = Date.now();
      r.history.unshift({
        roundId: cur.roundId,
        dbRoundId: cur.dbRoundId,
        crashPoint: cur.crashPoint,
        revealedServerSeed: cur.serverSeed,
        nonce: cur.nonce,
      });
      if (r.history.length > 60) r.history.length = 60;

      // Push live drops for everyone who cashed out with net positive.
      for (const bettor of cur.bettors.values()) {
        if (bettor.cashedOutAt === null) continue;
        const net = bettor.payoutCC - bettor.betCC;
        if (net <= 0n) continue;
        pushLiveDrop({
          playerId: bettor.userId,
          username: bettor.username,
          gameType: 'crash',
          outcomeLabel: `${bettor.cashedOutAt.toFixed(2)}×`,
          multiplier: bettor.cashedOutAt,
          netCC: net.toString(),
          payoutCC: bettor.payoutCC.toString(),
        });
      }

      // Persist losses + finalise the round row. Async, fire-and-forget.
      void finaliseCrash(cur).catch((err) => {
        console.error('[crash-room] finaliseCrash failed', {
          roundId: cur.roundId,
          err: err instanceof Error ? err.message : String(err),
        });
      });
    }
    return;
  }

  if (cur.phase === 'crashed') {
    if (elapsedMs >= CRASHED_PAUSE_MS) {
      void openBettingRound(cur.roundId + 1).then((next) => {
        r.current = next;
      });
    }
  }
}

/**
 * Settle every losing bet, update the game_rounds row with reveal + result.
 * Idempotent: settled bets are tracked in `cur.settled`.
 */
async function finaliseCrash(cur: RoundState): Promise<void> {
  const supabase = getSupabaseAdmin();

  // Make sure the round row exists (no bets → it may not have been created yet).
  // Only persist a round to DB if there was at least one bet — otherwise no data.
  if (cur.bettors.size > 0) {
    try {
      await ensureDbRound(cur);
    } catch (err) {
      console.error('[crash-room] ensureDbRound at crash failed', err);
    }
  }

  const losers: Bettor[] = [];
  for (const bettor of cur.bettors.values()) {
    if (bettor.cashedOutAt !== null) continue;
    if (cur.settling.has(bettor.betId) || cur.settled.has(bettor.betId)) continue;
    cur.settling.add(bettor.betId);
    losers.push(bettor);
  }

  await Promise.all(
    losers.map(async (bettor) => {
      try {
        await settleLoss(bettor);
        cur.settled.add(bettor.betId);
      } catch (err) {
        console.error('[crash-room] settleLoss failed', {
          betId: bettor.betId,
          err: err instanceof Error ? err.message : String(err),
        });
      } finally {
        cur.settling.delete(bettor.betId);
      }
    }),
  );

  if (!cur.finalised && cur.dbRoundId !== null) {
    const { error } = await supabase
      .from('game_rounds')
      .update({
        server_seed: cur.serverSeed,
        result: {
          crashPoint: cur.crashPoint,
          rngRaw: cur.rngRaw,
          bettors: cur.bettors.size,
        },
        ended_at: new Date().toISOString(),
      })
      .eq('id', cur.dbRoundId);

    if (error) {
      console.error('[crash-room] finalise game_rounds update failed', error.message);
      return;
    }
    cur.finalised = true;
  }
}

async function settleWin(bettor: Bettor, multiplier: number, payoutCC: bigint): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { error: betError } = await supabase
    .from('game_bets')
    .update({
      status: 'cashed_out',
      // Pass bigint as string — Postgres bigint columns accept stringified
      // integers via the PostgREST driver. Number(bigint) silently truncates
      // anything above 2^53 (e.g. 1000× of a big bet), losing money.
      payout_cc: payoutCC.toString(),
      multiplier,
      settled_at: new Date().toISOString(),
    })
    .eq('id', bettor.betId);

  if (betError) {
    throw new Error(`game_bets win update failed: ${betError.message}`);
  }

  if (bettor.mode === 'cc') {
    await wallet().apply({
      userId: bettor.userId,
      kind: 'bet_settle_win',
      deltaCc: payoutCC,
      refTable: 'game_bets',
      refId: bettor.betId,
      idempotencyKey: `win:${bettor.betId}`,
      metadata: { game: GAME_KIND, multiplier },
    });
    return;
  }

  // Skin mode: source skin was already DELETEd at bet time. Credit a random
  // skin from the live pool whose price is within ±15% of the payout value.
  bettor.wonSkin = await creditRandomSkinForPayout(
    bettor.userId,
    payoutCC,
    'crash',
    `crash:${bettor.betId}`,
  );
}

async function settleLoss(bettor: Bettor): Promise<void> {
  // Guest mode: in-memory yeterli, DB'ye dokunma
  if (bettor.betId.startsWith('guest:')) return;

  const supabase = getSupabaseAdmin();

  const { error: betError } = await supabase
    .from('game_bets')
    .update({
      status: 'lost',
      payout_cc: '0',
      multiplier: null,
      settled_at: new Date().toISOString(),
    })
    .eq('id', bettor.betId);

  if (betError) {
    throw new Error(`game_bets loss update failed: ${betError.message}`);
  }

  if (bettor.mode === 'cc') {
    // CC already debited at bet_lock — no further wallet change needed.
    return;
  }

  // Skin mode: source skin was already DELETEd at bet time via
  // consumeSourceSkin. Nothing to refund on a loss.
}

// ---------------------------------------------------------------------------
// Public API: placeBet / cashoutPlayer / snapshot
// ---------------------------------------------------------------------------

export interface PlaceBetInput {
  /** public.users.id (uuid) — gerçek auth varsa. Guest mode'da rastgele bir id. */
  userId: string;
  username: string;
  /** True ise hiçbir DB write yapılmaz (in-memory only). */
  isGuest?: boolean;
  mode: BetMode;
  /** For cc mode: raw stake. For skin mode: ignored — recomputed from the source skin's value. */
  betCC: bigint;
  autoCashout?: number;
  /** Required for skin mode: single user_inventory.id row used as the wager. */
  sourceInventoryId?: string;
  /** Bet slot index — kullanıcı round başına en fazla MAX_BETS_PER_USER bahis koyabilir. Default 0. */
  slot?: number;
}

const MAX_BETS_PER_USER = 2;

/**
 * Per-user in-flight bet serialisation. Two simultaneous POSTs from the same
 * user (slot 0 + slot 1) would both pass the `userBetCount < MAX_BETS_PER_USER`
 * check before either writes to `cur.bettors`, allowing a 3rd bet to slip in.
 * We serialise all bet placements per userId so the read/write pair is atomic.
 */
const betInFlight = new Map<string, Promise<unknown>>();

async function withUserBetLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = betInFlight.get(userId);
  const next = (async () => {
    if (prev) {
      try { await prev; } catch { /* ignore previous failures */ }
    }
    return fn();
  })();
  betInFlight.set(userId, next);
  try {
    return await next;
  } finally {
    if (betInFlight.get(userId) === next) betInFlight.delete(userId);
  }
}

export interface PlaceBetResult {
  ok: true;
  roundId: number;
  betId: string;
  stakeCC: string;
  bettors: number;
}

// UUID v4 pattern — guest userId'leri DB'den uzak tut
const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(s: string): boolean {
  return UUID_RX.test(s);
}

export async function placeBet(input: PlaceBetInput): Promise<PlaceBetResult> {
  // Serialise per-user bet placement so concurrent slot-0 / slot-1 POSTs from
  // the same user cannot bypass MAX_BETS_PER_USER via a TOCTOU race between
  // the count check and the `cur.bettors.set` write.
  return withUserBetLock(input.userId, () => placeBetImpl(input));
}

async function placeBetImpl(input: PlaceBetInput): Promise<PlaceBetResult> {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;

  if (cur.phase !== 'betting') {
    throw new Error('Bahis dönemi kapalı, sonraki rounda kadar bekle.');
  }
  const slot = input.slot ?? 0;
  if (slot < 0 || slot >= MAX_BETS_PER_USER) {
    throw new Error(`Geçersiz bahis slotu (0-${MAX_BETS_PER_USER - 1}).`);
  }
  const bettorKey = `${input.userId}:${slot}`;
  if (cur.bettors.has(bettorKey)) {
    throw new Error('Bu slot için zaten bahis yerleştirdin.');
  }
  // Kullanıcı başına toplam slot kontrolü
  let userBetCount = 0;
  for (const k of cur.bettors.keys()) {
    if (k.startsWith(`${input.userId}:`) || k === input.userId) userBetCount++;
  }
  if (userBetCount >= MAX_BETS_PER_USER) {
    throw new Error(`Round başına en fazla ${MAX_BETS_PER_USER} bahis koyabilirsin.`);
  }
  if (input.autoCashout !== undefined && (input.autoCashout < 1.01 || input.autoCashout > 1000)) {
    throw new Error('Otomatik çekiş 1.01 ile 1000× arasında olmalı.');
  }

  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new Error('En düşük bahis $0.10.');
  } else {
    if (!input.sourceInventoryId) {
      throw new Error('Skin bahsi için envanterden bir öğe seç.');
    }
  }

  // === Guest mode: DB'ye yazma, sadece in-memory ===
  if (input.isGuest === true) {
    if (input.mode === 'skin') {
      throw new Error('Skin bahsi için kayıtlı bir hesap gerekli (yakında).');
    }
    cur.bettors.set(bettorKey, {
      userId: input.userId,
      username: input.username,
      mode: 'cc',
      skinCount: 0,
      sourceInventoryId: null,
      betCC: input.betCC,
      autoCashout: input.autoCashout,
      cashedOutAt: null,
      payoutCC: 0n,
      betId: `guest:${input.userId}:${cur.roundId}:${slot}`,
      wonSkin: null,
    });
    return { ok: true, roundId: cur.roundId, betId: `guest:${input.userId}:${cur.roundId}:${slot}`, stakeCC: input.betCC.toString(), bettors: cur.bettors.size };
  }

  const supabase = getSupabaseAdmin();
  const dbRoundId = await ensureDbRound(cur);

  // Resolve the skin-mode stake before opening the bet row so we can persist
  // the right stake_cc up front. Source skin is loaded (ownership asserted)
  // but NOT yet consumed — we DELETE it only after the bet row exists.
  let resolvedStakeCC: bigint = input.betCC;
  if (input.mode === 'skin') {
    const src = await loadSourceSkin(input.userId, input.sourceInventoryId!);
    if (src.valueCC < MIN_BET_CC) {
      throw new Error('Kaynak skin değeri minimum bahisin altında');
    }
    resolvedStakeCC = src.valueCC;
  }

  // Insert the bet row first so wallet_apply / consumeSourceSkin can reference
  // it for idempotency and audit.
  // Bigint columns: stringified to preserve precision above 2^53.
  const provisionalStake: string = resolvedStakeCC.toString();

  const { data: betRow, error: betInsertError } = await supabase
    .from('game_bets')
    .insert({
      round_id: dbRoundId,
      user_id: input.userId,
      game: GAME_KIND,
      mode: input.mode,
      stake_cc: provisionalStake,
      payout_cc: '0',
      multiplier: null,
      status: 'placed',
      auto_cashout: input.autoCashout ?? null,
      payload:
        input.mode === 'skin'
          ? { sourceInventoryId: input.sourceInventoryId }
          : {},
      settled_at: null,
    })
    .select('id')
    .single();

  if (betInsertError || !betRow) {
    throw new Error(`game_bets insert failed: ${betInsertError?.message ?? 'no row'}`);
  }
  const betId = betRow.id as string;

  // Try to lock the stake. If it fails we delete the bet row so retries can succeed.
  let stakeCC: bigint;
  try {
    if (input.mode === 'cc') {
      await wallet().apply({
        userId: input.userId,
        kind: 'bet_lock',
        deltaCc: -input.betCC,
        refTable: 'game_bets',
        refId: betId,
        idempotencyKey: `bet_lock:${betId}`,
        metadata: { game: GAME_KIND, roundId: cur.roundId },
      });
      stakeCC = input.betCC;
    } else {
      // Race-safe DELETE of the source inventory row. If another route
      // already consumed this skin (or its status changed), this throws.
      await consumeSourceSkin(input.userId, input.sourceInventoryId!, `crash:${betId}`);
      stakeCC = resolvedStakeCC;
    }
  } catch (err) {
    // Roll the bet row back — Supabase JS has no client tx so we compensate manually.
    await supabase.from('game_bets').delete().eq('id', betId);
    throw err;
  }

  cur.bettors.set(bettorKey, {
    userId: input.userId,
    username: input.username,
    mode: input.mode,
    betId,
    betCC: stakeCC,
    autoCashout: input.autoCashout,
    cashedOutAt: null,
    payoutCC: 0n,
    sourceInventoryId: input.mode === 'skin' ? input.sourceInventoryId ?? null : null,
    skinCount: input.mode === 'skin' ? 1 : 0,
    wonSkin: null,
  });

  return {
    ok: true,
    roundId: cur.roundId,
    betId,
    stakeCC: stakeCC.toString(),
    bettors: cur.bettors.size,
  };
}

// ============================================================
// CANCEL BET — user can withdraw their bet during the betting phase
// and get a full refund. Locked after `running` phase starts.
// ============================================================

export interface CancelBetResult {
  ok: true;
  roundId: number;
  refundCC: string;
}

export async function cancelBet(userId: string, slot: number = 0): Promise<CancelBetResult> {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;

  // Only allow cancel during the betting window — once the round starts running
  // the stake is in-flight and must follow the cashout/bust path.
  if (cur.phase !== 'betting') {
    throw new Error('İptal süresi doldu — round başladı.');
  }

  const bettorKey = `${userId}:${slot}`;
  const bettor = cur.bettors.get(bettorKey);
  if (!bettor) throw new Error('Bu slot için aktif bahsin yok.');

  // Guest mode: no DB, just remove from memory and report stake as refund.
  if (bettor.betId.startsWith('guest:')) {
    cur.bettors.delete(bettorKey);
    return { ok: true, roundId: cur.roundId, refundCC: bettor.betCC.toString() };
  }

  // Skin mode unlock is not yet implemented as a DB RPC — refuse for now so
  // we don't silently lose the user's skins. CC mode is the v1 path.
  if (bettor.mode === 'skin') {
    throw new Error('Skin bahsi iptali yakında — şimdilik sadece CC bahsi iptal edilebilir.');
  }

  // Refund the stake via the wallet ledger. Idempotent on the bet row.
  await wallet().apply({
    userId,
    kind: 'bet_settle_refund',
    deltaCc: bettor.betCC,
    refTable: 'game_bets',
    refId: bettor.betId,
    idempotencyKey: `bet_refund:${bettor.betId}`,
    metadata: { game: GAME_KIND, roundId: cur.roundId, reason: 'user_cancel' },
  });

  // Mark the bet row as refunded (existing enum value — see init_foundation.sql).
  const supabase = getSupabaseAdmin();
  await supabase
    .from('game_bets')
    .update({ status: 'refunded', payout_cc: '0', settled_at: new Date().toISOString() })
    .eq('id', bettor.betId);

  // Remove from in-memory state so the tick loop won't try to settle it.
  cur.bettors.delete(bettorKey);

  return { ok: true, roundId: cur.roundId, refundCC: bettor.betCC.toString() };
}

export interface CashoutWonSkin {
  id: string;
  inventoryId: string;
  name: string;
  imageUrl: string;
  rarity: string;
  priceCC: string;
}

export type CashoutResult =
  | {
      ok: true;
      roundId: number;
      multiplier: number;
      payoutCC: string;
      busted: false;
      /** Skin mode only: the skin credited to the inventory on a win. */
      wonSkin: CashoutWonSkin | null;
    }
  | {
      ok: false;
      code: 'busted_in_flight';
      roundId: number;
      multiplier: number;
      payoutCC: '0';
      busted: true;
    };

/** Latency tolerance window for cashout-vs-bust race. See cashoutPlayer. */
const CASHOUT_LATENCY_GRACE_MS = 150;

export async function cashoutPlayer(userId: string, slot: number = 0): Promise<CashoutResult> {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  if (cur.phase !== 'running') throw new Error('Round çalışmıyor.');

  const bettor = cur.bettors.get(`${userId}:${slot}`);
  if (!bettor) throw new Error('Bu slot için bahsin yok.');
  if (bettor.cashedOutAt !== null) {
    return {
      ok: true,
      roundId: cur.roundId,
      multiplier: bettor.cashedOutAt,
      payoutCC: bettor.payoutCC.toString(),
      busted: false,
      wonSkin: serialiseWonSkin(bettor.wonSkin),
    };
  }

  // Latency grace: the displayed multiplier on the client trails the server's
  // wall-clock by network RTT + render frame (~100-250ms). Without a grace
  // window, a click at displayed 1.95× lands on a server already at 1.99× of
  // a 1.99× crash and gets unfairly rejected. We bias the cashout decision
  // by CASHOUT_LATENCY_GRACE_MS so an honest click that BEAT the crash on
  // the user's screen still wins, capped just below the actual crashPoint.
  // Trade-off: a player can squeeze ~150ms of extra multiplier vs. raw wall
  // clock, but cannot cross the crashPoint — the cap ensures fairness for
  // the house. If the grace-shifted multiplier is ALSO past crash, the
  // request is genuinely too late and we bust.
  const now = Date.now();
  const elapsedMs = now - cur.phaseStartedAt;
  const serverMult = multiplierAt(elapsedMs / 1000);
  const tolerantMult = multiplierAt(Math.max(0, elapsedMs - CASHOUT_LATENCY_GRACE_MS) / 1000);

  if (tolerantMult >= cur.crashPoint) {
    // Already crashed even with grace — let the tick loop's bust handler settle.
    return {
      ok: false,
      code: 'busted_in_flight',
      roundId: cur.roundId,
      multiplier: cur.crashPoint,
      payoutCC: '0',
      busted: true,
    };
  }

  // Accept: cap at min(serverMult, crashPoint - 0.01) so we never pay a
  // multiplier at or above the actual crash point.
  const capped = Math.min(serverMult, cur.crashPoint - 0.01);
  const currentMult = Math.max(1.01, Math.floor(capped * 100) / 100);

  // Mark in-memory immediately so the tick loop's auto-cashout pass skips this bet.
  bettor.cashedOutAt = currentMult;
  bettor.payoutCC = (bettor.betCC * BigInt(Math.round(currentMult * 100))) / 100n;

  // Guest mode: DB'ye dokunma, sadece in-memory döndür.
  if (bettor.betId.startsWith('guest:')) {
    return {
      ok: true,
      roundId: cur.roundId,
      multiplier: currentMult,
      payoutCC: bettor.payoutCC.toString(),
      busted: false,
      wonSkin: null,
    };
  }

  // Settle in DB — block the caller so the response reflects the persisted state.
  if (cur.settling.has(bettor.betId) || cur.settled.has(bettor.betId)) {
    return {
      ok: true,
      roundId: cur.roundId,
      multiplier: currentMult,
      payoutCC: bettor.payoutCC.toString(),
      busted: false,
      wonSkin: serialiseWonSkin(bettor.wonSkin),
    };
  }

  cur.settling.add(bettor.betId);
  try {
    await settleWin(bettor, currentMult, bettor.payoutCC);
    cur.settled.add(bettor.betId);
  } catch (err) {
    // Revert in-memory cashout so the user can retry / so a re-bust path will lose properly.
    bettor.cashedOutAt = null;
    bettor.payoutCC = 0n;
    throw err instanceof Error ? err : new Error(String(err));
  } finally {
    cur.settling.delete(bettor.betId);
  }

  return {
    ok: true,
    roundId: cur.roundId,
    multiplier: currentMult,
    payoutCC: bettor.payoutCC.toString(),
    busted: false,
    wonSkin: serialiseWonSkin(bettor.wonSkin),
  };
}

function serialiseWonSkin(s: CreditedSkin | null): CashoutWonSkin | null {
  if (s === null) return null;
  return {
    id: s.id,
    inventoryId: s.inventoryId,
    name: s.name,
    imageUrl: s.imageUrl,
    rarity: s.rarity,
    priceCC: s.priceCC.toString(),
  };
}

export interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: BettorSerialised[];
  /** Only set when phase === 'crashed'. */
  crashPoint: number | null;
  /** Revealed server seed for the most recently crashed round. */
  revealedServerSeed: string | null;
  history: { roundId: number; crashPoint: number }[];
}

export function snapshot(): Snapshot {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  const bettors: BettorSerialised[] = [];
  for (const [key, b] of cur.bettors.entries()) {
    bettors.push(serialiseBettor(key, b));
  }
  return {
    roundId: cur.roundId,
    phase: cur.phase,
    phaseStartedAt: cur.phaseStartedAt,
    serverSeedHash: cur.serverSeedHash,
    nonce: cur.nonce,
    bettors,
    crashPoint: cur.phase === 'crashed' ? cur.crashPoint : null,
    revealedServerSeed: cur.phase === 'crashed' ? cur.serverSeed : null,
    history: r.history.slice(0, 60).map((h) => ({ roundId: h.roundId, crashPoint: h.crashPoint })),
  };
}

function serialiseBettor(key: string, b: Bettor): BettorSerialised {
  return {
    // playerId = bettorKey (`userId:slot`) — client her slotu ayırt edebilir
    playerId: key,
    userId: b.userId,
    username: b.username,
    mode: b.mode,
    betCC: b.betCC.toString(),
    autoCashout: b.autoCashout ?? null,
    cashedOutAt: b.cashedOutAt,
    payoutCC: b.payoutCC.toString(),
    skinCount: b.skinCount,
  };
}

/**
 * Phase durations exported so the client can compute countdowns without an
 * extra round trip. Keep these in sync with the timings used above.
 */
export const TIMINGS = {
  bettingMs: BETTING_DURATION_MS,
  crashedMs: CRASHED_PAUSE_MS,
} as const;
