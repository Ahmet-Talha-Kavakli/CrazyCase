import 'server-only';
import {
  rouletteRoll, PAYOUT_MULTIPLIER, WHEEL_ORDER, WHEEL_SIZE,
  type RouletteColor,
} from '@crazycase/game-roulette';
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
 * Roulette continuous room.
 *
 * Phase loop:
 *   betting  (10s) — kullanıcılar herhangi bir veya birden çok renge bahis koyar
 *   spinning (5s)  — wheel görsel olarak döner, kazanan slot zaten belli
 *   resolved (3s)  — sonuç gösterilir, settlement yapılır, sonraki round açılır
 *
 * Crash sistemi ile aynı pattern: tick loop, in-memory bettors Map, async DB writes
 * fired with `void asyncFn().catch(log)`, idempotent settlement guards.
 */

const TICK_INTERVAL_MS = 100;
const BETTING_DURATION_MS = 12_000;
const SPINNING_DURATION_MS = 9_500;
const RESOLVED_DURATION_MS = 3_500;
/** Server tarafında bahis penceresinin son X ms'i — late-arriving bet'leri reddetmek için. */
const BETTING_CUTOFF_GRACE_MS = 200;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const GAME_KIND = 'roulette' as const;

export type Phase = 'betting' | 'spinning' | 'resolved';
export type BetMode = 'cc' | 'skin';

export interface ColorBet {
  color: RouletteColor;
  betId: string;
  mode: BetMode;
  betCC: bigint;
  /** Skin mode: id of the source inventory row consumed as stake. */
  sourceInventoryId: string | null;
  /** Skin mode: kept for legacy clients; always 0 or 1 under single-source. */
  skinCount: number;
  /** Net payout (excluding stake refund). 0 if lost; stake × multiplier if won. */
  payoutCC: bigint;
  /** Skin mode + won: skin credited from the pool. */
  wonSkin: CreditedSkin | null;
}

export interface Bettor {
  userId: string;
  username: string;
  /** Per-color bets; max one bet per color per user per round. */
  bets: Map<RouletteColor, ColorBet>;
}

export interface ColorBetSerialised {
  color: RouletteColor;
  betCC: string;
  payoutCC: string;
  mode: BetMode;
  skinCount: number;
  /** Skin mode + won: the skin credited to inventory. */
  wonSkin: {
    id: string;
    inventoryId: string;
    name: string;
    imageUrl: string;
    rarity: string;
    priceCC: string;
  } | null;
}

export interface BettorSerialised {
  playerId: string;
  username: string;
  bets: ColorBetSerialised[];
  totalBetCC: string;
  totalPayoutCC: string;
}

export interface HistoryEntry {
  roundId: number;
  dbRoundId: string | null;
  winningSlot: number;
  winningColor: RouletteColor;
  revealedServerSeed: string;
  nonce: number;
}

interface RoundState {
  roundId: number;
  dbRoundId: string | null;
  dbRoundInitPromise: Promise<string> | null;
  phase: Phase;
  phaseStartedAt: number;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  /** Önceden hesaplanmış kazanan slot — wheel açılırken duyurulur. */
  winningSlot: number;
  winningColor: RouletteColor;
  rngRaw: string;
  bettors: Map<string, Bettor>;
  settling: Set<string>;
  settled: Set<string>;
  finalised: boolean;
}

interface RoomState {
  current: RoundState | null;
  history: HistoryEntry[];
  loopHandle: ReturnType<typeof setInterval> | null;
  initialising: Promise<void> | null;
}

const globalForRoom = globalThis as unknown as { __rouletteRoom?: RoomState };

function room(): RoomState {
  if (globalForRoom.__rouletteRoom === undefined) {
    globalForRoom.__rouletteRoom = { current: null, history: [], loopHandle: null, initialising: null };
  }
  return globalForRoom.__rouletteRoom;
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
  const { slot, color } = rouletteRoll(rngRaw);

  return {
    roundId,
    dbRoundId: null,
    dbRoundInitPromise: null,
    phase: 'betting',
    phaseStartedAt: Date.now(),
    serverSeed,
    serverSeedHash,
    nonce,
    winningSlot: slot,
    winningColor: color,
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
      throw new Error(`roulette-room: failed to upsert game_rounds: ${error?.message ?? 'no row'}`);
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
      cur.phase = 'spinning';
      cur.phaseStartedAt = Date.now();
    }
    return;
  }

  if (cur.phase === 'spinning') {
    if (elapsedMs >= SPINNING_DURATION_MS) {
      cur.phase = 'resolved';
      cur.phaseStartedAt = Date.now();

      for (const bettor of cur.bettors.values()) {
        for (const cb of bettor.bets.values()) {
          if (cb.color === cur.winningColor) {
            const mult = PAYOUT_MULTIPLIER[cb.color];
            cb.payoutCC = cb.betCC * BigInt(mult);
          } else {
            cb.payoutCC = 0n;
          }
        }
      }

      r.history.unshift({
        roundId: cur.roundId,
        dbRoundId: cur.dbRoundId,
        winningSlot: cur.winningSlot,
        winningColor: cur.winningColor,
        revealedServerSeed: cur.serverSeed,
        nonce: cur.nonce,
      });
      if (r.history.length > 60) r.history.length = 60;

      for (const bettor of cur.bettors.values()) {
        let net = 0n;
        let totalStake = 0n;
        for (const cb of bettor.bets.values()) {
          net += cb.payoutCC;
          totalStake += cb.betCC;
        }
        const profit = net - totalStake;
        if (profit > 0n) {
          pushLiveDrop({
            playerId: bettor.userId,
            username: bettor.username,
            gameType: 'roulette',
            outcomeLabel: cur.winningColor.toUpperCase(),
            multiplier: PAYOUT_MULTIPLIER[cur.winningColor],
            netCC: profit.toString(),
            payoutCC: net.toString(),
          });
        }
      }

      void finaliseRound(cur).catch((err) => {
        console.error('[roulette-room] finaliseRound failed', {
          roundId: cur.roundId,
          err: err instanceof Error ? err.message : String(err),
        });
      });
    }
    return;
  }

  if (cur.phase === 'resolved') {
    if (elapsedMs >= RESOLVED_DURATION_MS) {
      void openBettingRound(cur.roundId + 1).then((next) => {
        r.current = next;
      });
    }
  }
}

async function finaliseRound(cur: RoundState): Promise<void> {
  const supabase = getSupabaseAdmin();

  if (cur.bettors.size > 0) {
    try { await ensureDbRound(cur); } catch (err) {
      console.error('[roulette-room] ensureDbRound at finalise failed', err);
    }
  }

  const settlements: { bettor: Bettor; cb: ColorBet }[] = [];
  for (const bettor of cur.bettors.values()) {
    for (const cb of bettor.bets.values()) {
      if (cur.settling.has(cb.betId) || cur.settled.has(cb.betId)) continue;
      cur.settling.add(cb.betId);
      settlements.push({ bettor, cb });
    }
  }

  await Promise.all(settlements.map(async ({ bettor, cb }) => {
    try {
      if (cb.payoutCC > 0n) {
        await settleWin(bettor, cb, cur.winningColor);
      } else {
        await settleLoss(cb);
      }
      cur.settled.add(cb.betId);
    } catch (err) {
      console.error('[roulette-room] settle failed', {
        betId: cb.betId,
        err: err instanceof Error ? err.message : String(err),
      });
    } finally {
      cur.settling.delete(cb.betId);
    }
  }));

  if (!cur.finalised && cur.dbRoundId !== null) {
    const { error } = await supabase
      .from('game_rounds')
      .update({
        server_seed: cur.serverSeed,
        result: {
          winningSlot: cur.winningSlot,
          winningColor: cur.winningColor,
          rngRaw: cur.rngRaw,
          bettors: cur.bettors.size,
        },
        ended_at: new Date().toISOString(),
      })
      .eq('id', cur.dbRoundId);
    if (error) {
      console.error('[roulette-room] finalise game_rounds update failed', error.message);
      return;
    }
    cur.finalised = true;
  }
}

async function settleWin(bettor: Bettor, cb: ColorBet, winningColor: RouletteColor): Promise<void> {
  if (cb.betId.startsWith('guest:')) return;
  const supabase = getSupabaseAdmin();
  const mult = PAYOUT_MULTIPLIER[winningColor];

  const { error: betError } = await supabase
    .from('game_bets')
    .update({
      status: 'won',
      payout_cc: Number(cb.payoutCC),
      multiplier: mult,
      settled_at: new Date().toISOString(),
    })
    .eq('id', cb.betId);
  if (betError) throw new Error(`game_bets win update failed: ${betError.message}`);

  if (cb.mode === 'cc') {
    await wallet().apply({
      userId: bettor.userId,
      kind: 'bet_settle_win',
      deltaCc: cb.payoutCC,
      refTable: 'game_bets',
      refId: cb.betId,
      idempotencyKey: `win:${cb.betId}`,
      metadata: { game: GAME_KIND, color: cb.color },
    });
    return;
  }

  // Skin mode: source was already DELETEd during stake; credit a pool skin
  // priced near the payout to the inventory as the prize.
  cb.wonSkin = await creditRandomSkinForPayout(
    bettor.userId,
    cb.payoutCC,
    'roulette',
    `roulette:${cb.betId}`,
  );
}

async function settleLoss(cb: ColorBet): Promise<void> {
  if (cb.betId.startsWith('guest:')) return;
  const supabase = getSupabaseAdmin();

  const { error: betError } = await supabase
    .from('game_bets')
    .update({
      status: 'lost',
      payout_cc: 0,
      multiplier: null,
      settled_at: new Date().toISOString(),
    })
    .eq('id', cb.betId);
  if (betError) throw new Error(`game_bets loss update failed: ${betError.message}`);

  // Skin-mode loss: source row was already DELETEd during stake — nothing to do.
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface PlaceBetInput {
  userId: string;
  username: string;
  isGuest?: boolean;
  color: RouletteColor;
  mode: BetMode;
  betCC: bigint;
  /** Skin mode: single inventory row id used as the stake for this color. */
  sourceInventoryId?: string;
}

export interface PlaceBetResult {
  ok: true;
  roundId: number;
  betId: string;
  stakeCC: string;
  totalBetsInRound: number;
}

const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(s: string): boolean { return UUID_RX.test(s); }

export async function placeBet(input: PlaceBetInput): Promise<PlaceBetResult> {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;

  // Phase kontrolü — küçük bir grace window ile (client→server gecikmesini absorbe et).
  // Eğer phase betting değilse ama spinning'e geçeli BETTING_CUTOFF_GRACE_MS'den az olduysa kabul et.
  if (cur.phase !== 'betting') {
    const sinceSpin = Date.now() - cur.phaseStartedAt;
    if (cur.phase !== 'spinning' || sinceSpin > BETTING_CUTOFF_GRACE_MS) {
      throw new Error('Bahis dönemi kapalı, sonraki rounda kadar bekle.');
    }
  }
  if (!['red', 'black', 'green'].includes(input.color)) {
    throw new Error(`Geçersiz renk: ${input.color}`);
  }
  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new Error(`En düşük bahis ${MIN_BET_CC} CC.`);
    if (input.betCC > MAX_BET_CC) throw new Error(`Maksimum bahis ${MAX_BET_CC} CC.`);
  } else if (!input.sourceInventoryId) {
    throw new Error('Skin bahsi için envanterden bir öğe seç.');
  }

  let bettor = cur.bettors.get(input.userId);
  if (bettor === undefined) {
    bettor = { userId: input.userId, username: input.username, bets: new Map() };
    cur.bettors.set(input.userId, bettor);
  }
  if (bettor.bets.has(input.color)) {
    throw new Error(`${input.color} rengine zaten bahis koydun.`);
  }

  // === Guest mode ===
  if (input.isGuest === true) {
    if (input.mode === 'skin') {
      throw new Error('Skin bahsi için kayıtlı bir hesap gerekli (yakında).');
    }
    const betId = `guest:${input.userId}:${cur.roundId}:${input.color}`;
    bettor.bets.set(input.color, {
      color: input.color,
      betId,
      mode: 'cc',
      betCC: input.betCC,
      sourceInventoryId: null,
      skinCount: 0,
      payoutCC: 0n,
      wonSkin: null,
    });
    return {
      ok: true,
      roundId: cur.roundId,
      betId,
      stakeCC: input.betCC.toString(),
      totalBetsInRound: countTotalBets(cur),
    };
  }

  if (!isUuid(input.userId)) throw new Error('Geçersiz userId formatı.');

  const supabase = getSupabaseAdmin();

  // Skin mode: resolve & validate the source skin BEFORE inserting bet, so the
  // stake_cc column is correct on the first write.
  let stakeCC: bigint;
  if (input.mode === 'cc') {
    stakeCC = input.betCC;
  } else {
    const src = await loadSourceSkin(input.userId, input.sourceInventoryId!);
    if (src.valueCC < MIN_BET_CC) {
      throw new Error('Kaynak skin değeri minimum bahisin altında.');
    }
    if (src.valueCC > MAX_BET_CC) {
      throw new Error('Kaynak skin değeri maksimum bahisi aşıyor.');
    }
    stakeCC = src.valueCC;
  }

  const dbRoundId = await ensureDbRound(cur);

  const { data: betRow, error: betInsertError } = await supabase
    .from('game_bets')
    .insert({
      round_id: dbRoundId,
      user_id: input.userId,
      game: GAME_KIND,
      mode: input.mode,
      stake_cc: Number(stakeCC),
      payout_cc: 0,
      multiplier: null,
      status: 'placed',
      auto_cashout: null,
      payload: input.mode === 'skin'
        ? { color: input.color, sourceInventoryId: input.sourceInventoryId }
        : { color: input.color },
      settled_at: null,
    })
    .select('id')
    .single();
  if (betInsertError || !betRow) {
    throw new Error(`game_bets insert failed: ${betInsertError?.message ?? 'no row'}`);
  }
  const betId = betRow.id as string;

  try {
    if (input.mode === 'cc') {
      await wallet().apply({
        userId: input.userId,
        kind: 'bet_lock',
        deltaCc: -input.betCC,
        refTable: 'game_bets',
        refId: betId,
        idempotencyKey: `bet_lock:${betId}`,
        metadata: { game: GAME_KIND, color: input.color, roundId: cur.roundId },
      });
    } else {
      await consumeSourceSkin(input.userId, input.sourceInventoryId!, `roulette:${betId}`);
    }
  } catch (err) {
    await supabase.from('game_bets').delete().eq('id', betId);
    throw err;
  }

  bettor.bets.set(input.color, {
    color: input.color,
    betId,
    mode: input.mode,
    betCC: stakeCC,
    sourceInventoryId: input.mode === 'skin' ? input.sourceInventoryId ?? null : null,
    skinCount: input.mode === 'skin' ? 1 : 0,
    payoutCC: 0n,
    wonSkin: null,
  });

  return {
    ok: true,
    roundId: cur.roundId,
    betId,
    stakeCC: stakeCC.toString(),
    totalBetsInRound: countTotalBets(cur),
  };
}

function countTotalBets(cur: RoundState): number {
  let n = 0;
  for (const b of cur.bettors.values()) n += b.bets.size;
  return n;
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

export interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: BettorSerialised[];
  winningSlot: number | null;
  winningColor: RouletteColor | null;
  revealedServerSeed: string | null;
  history: { roundId: number; winningSlot: number; winningColor: RouletteColor }[];
  timings: { bettingMs: number; spinningMs: number; resolvedMs: number };
  potByColor: { red: string; black: string; green: string };
}

export function snapshot(): Snapshot {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  const bettors: BettorSerialised[] = [];
  const potByColor = { red: 0n, black: 0n, green: 0n };

  for (const b of cur.bettors.values()) {
    const bets: ColorBetSerialised[] = [];
    let totalBet = 0n;
    let totalPay = 0n;
    for (const cb of b.bets.values()) {
      bets.push({
        color: cb.color,
        betCC: cb.betCC.toString(),
        payoutCC: cb.payoutCC.toString(),
        mode: cb.mode,
        skinCount: cb.skinCount,
        wonSkin: cb.wonSkin === null ? null : {
          id: cb.wonSkin.id,
          inventoryId: cb.wonSkin.inventoryId,
          name: cb.wonSkin.name,
          imageUrl: cb.wonSkin.imageUrl,
          rarity: cb.wonSkin.rarity,
          priceCC: cb.wonSkin.priceCC.toString(),
        },
      });
      totalBet += cb.betCC;
      totalPay += cb.payoutCC;
      potByColor[cb.color] += cb.betCC;
    }
    bettors.push({
      playerId: b.userId,
      username: b.username,
      bets,
      totalBetCC: totalBet.toString(),
      totalPayoutCC: totalPay.toString(),
    });
  }

  const reveal = cur.phase === 'spinning' || cur.phase === 'resolved';

  return {
    roundId: cur.roundId,
    phase: cur.phase,
    phaseStartedAt: cur.phaseStartedAt,
    serverSeedHash: cur.serverSeedHash,
    nonce: cur.nonce,
    bettors,
    winningSlot: reveal ? cur.winningSlot : null,
    winningColor: reveal ? cur.winningColor : null,
    revealedServerSeed: cur.phase === 'resolved' ? cur.serverSeed : null,
    history: r.history.slice(0, 30).map((h) => ({
      roundId: h.roundId,
      winningSlot: h.winningSlot,
      winningColor: h.winningColor,
    })),
    timings: {
      bettingMs: BETTING_DURATION_MS,
      spinningMs: SPINNING_DURATION_MS,
      resolvedMs: RESOLVED_DURATION_MS,
    },
    potByColor: {
      red: potByColor.red.toString(),
      black: potByColor.black.toString(),
      green: potByColor.green.toString(),
    },
  };
}

export const TIMINGS = {
  bettingMs: BETTING_DURATION_MS,
  spinningMs: SPINNING_DURATION_MS,
  resolvedMs: RESOLVED_DURATION_MS,
} as const;

export const WHEEL = { ORDER: WHEEL_ORDER, SIZE: WHEEL_SIZE } as const;
