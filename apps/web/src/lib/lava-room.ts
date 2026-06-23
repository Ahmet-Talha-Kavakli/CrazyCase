import 'server-only';
import {
  BOARD_SIZE,
  lavaLayoutFromHex,
  turnMultiplier,
  type LavaLayout,
} from '@crazycase/game-lava';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { pushLiveDrop } from './live-drops';
import {
  loadSourceSkin,
  consumeSourceSkin,
  creditRandomSkinForPayout,
  type CreditedSkin,
} from './skin-mode';

export type BetMode = 'cc' | 'skin';

/**
 * Lava room — single-shot round model.
 *
 * Each round is independent. No turns, no ladder, no decision phase.
 *   betting   (10s)  → users pick 1 cell + place a bet
 *   reveal    (4s)   → server reveals lava layout; surviving bets auto-paid
 *   settled   (3s)   → short pause + seed reveal, then new round
 *
 * Per-player streak/can are tracked in a persistent map keyed by playerId,
 * not by round. They carry across rounds.
 *
 * Streak: every consecutive round the player bets AND wins → +1 streak.
 *   Round multiplier applied to a bet = baseMultiplier × (1 + streak × 0.05)
 *   Losing (lava) or hitting auto-bet → streak resets to 0.
 *
 * Can (lives): protects an active streak from being lost by skipping rounds.
 *   - streak === 0: skipping is free, no cost
 *   - streak > 0 and player skips a round: 1 can burns (default 5 lives)
 *   - cans reach 0 + player still skips: server places a forced min-bet (10 CC)
 *     on a random cell. Outcome ends the cycle: streak + cans both reset.
 *   - Winning a round refills cans back to MAX_LIVES (since you're actively engaged).
 */

const TICK_INTERVAL_MS = 100;
const BETTING_DURATION_MS = 10_000;
const REVEAL_DURATION_MS = 4_000;
const SETTLED_DURATION_MS = 3_000;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;
const MAX_LIVES = 3;
const STREAK_BONUS_PER_LEVEL = 0.05;
const FORCED_AUTO_BET_CC = 10n;

export type Phase = 'betting' | 'reveal' | 'settled';

export interface BettorState {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot: boolean;
  betCC: bigint;
  cellIndex: number;
  /** Was this bet placed by the auto-bet system because the player ran out of cans? */
  isAutoBet: boolean;
  /** Multiplier applied to this bet (base × (1 + streak×0.05)). Set at reveal time. */
  multiplier: number;
  busted: boolean;
  payoutCC: bigint;
  settled: boolean;
  /** 'cc' | 'skin'. CC is default (bots and back-compat). */
  mode: BetMode;
  /** Skin-mode only: source inventory row that was DELETEd to fund the bet. */
  sourceInventoryId: string | null;
  /** Skin-mode win only: credited prize skin (set asynchronously after settlement). */
  wonSkin: CreditedSkin | null;
}

export interface BettorSerialised {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot: boolean;
  betCC: string;
  cellIndex: number;
  isAutoBet: boolean;
  multiplier: number;
  busted: boolean;
  payoutCC: string;
  settled: boolean;
  mode: BetMode;
  wonSkin: {
    id: string;
    inventoryId: string;
    name: string;
    imageUrl: string;
    rarity: string;
    priceCC: string;
  } | null;
}

/** Per-player persistent state across rounds. */
export interface PlayerMeta {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot: boolean;
  streak: number;
  livesRemaining: number;
  /** Round IDs the player explicitly placed a bet in (used to detect skips). */
  lastBetRoundId: number | null;
}

export interface PlayerMetaSerialised {
  playerId: string;
  streak: number;
  livesRemaining: number;
}

export interface RoundHistoryEntry {
  roundId: number;
  layout: LavaLayout;
  revealedServerSeed: string;
  nonce: number;
}

interface RoundState {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  /** Only set after reveal. */
  currentLayout: LavaLayout | null;
  /** Base multiplier for this round (set after reveal). */
  baseMultiplier: number;
  bettors: Map<string, BettorState>;
}

interface RoomState {
  current: RoundState | null;
  history: RoundHistoryEntry[];
  /** Player meta persists across rounds. */
  players: Map<string, PlayerMeta>;
  loopHandle: ReturnType<typeof setInterval> | null;
  initialising: Promise<void> | null;
  ticking: boolean;
}

const globalForRoom = globalThis as unknown as { __lavaRoom?: RoomState };

function room(): RoomState {
  if (globalForRoom.__lavaRoom === undefined) {
    globalForRoom.__lavaRoom = {
      current: null,
      history: [],
      players: new Map(),
      loopHandle: null,
      initialising: null,
      ticking: false,
    };
  }
  return globalForRoom.__lavaRoom;
}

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
      r.loopHandle = setInterval(() => {
        void tick();
      }, TICK_INTERVAL_MS);
    }
  })();
  await r.initialising;
  r.initialising = null;
}

async function openBettingRound(roundId: number): Promise<RoundState> {
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  // Pre-compute layout NOW (so we can announce lavaCount during betting), but
  // only expose cell indices at reveal time. The hash commits us to this
  // layout so it stays provably fair.
  const clientSeed = `round-${roundId}`;
  const rngHex = await computeHMAC(serverSeed, clientSeed, roundId);
  const layout = lavaLayoutFromHex(rngHex);
  return {
    roundId,
    phase: 'betting',
    phaseStartedAt: Date.now(),
    serverSeed,
    serverSeedHash,
    nonce: roundId,
    currentLayout: layout,
    baseMultiplier: turnMultiplier(layout.lavaCount, 0),
    bettors: new Map(),
  };
}

async function tick(): Promise<void> {
  const r = room();
  if (r.current === null) return;
  if (r.ticking) return;
  r.ticking = true;
  try {
    const cur = r.current;
    const elapsedMs = Date.now() - cur.phaseStartedAt;

    if (cur.phase === 'betting') {
      // Bots trickle in throughout the betting phase (not all at once at end).
      addBotsBetsIncremental(cur, elapsedMs);
      if (elapsedMs >= BETTING_DURATION_MS) {
        addForcedBetsForBrokeCans(cur, r);
        await transitionToReveal(cur, r);
      }
      return;
    }

    if (cur.phase === 'reveal' && elapsedMs >= REVEAL_DURATION_MS) {
      finalizeRound(cur, r);
      return;
    }

    if (cur.phase === 'settled' && elapsedMs >= SETTLED_DURATION_MS) {
      applySkipPenalties(cur, r);
      const next = await openBettingRound(cur.roundId + 1);
      r.current = next;
    }
  } finally {
    r.ticking = false;
  }
}

async function transitionToReveal(cur: RoundState, r: RoomState): Promise<void> {
  // Layout was already computed at betting open so lavaCount could be shown
  // during betting. We just transition phase and settle bets.
  const layout = cur.currentLayout!;

  for (const b of cur.bettors.values()) {
    const meta = ensurePlayerMeta(r, b.playerId, b.username, b.avatarColor, b.isBot);
    const streakBonus = 1 + meta.streak * STREAK_BONUS_PER_LEVEL;
    const finalMult = cur.baseMultiplier * streakBonus;
    b.multiplier = Math.floor(finalMult * 100) / 100;

    if (layout.lavaCells.includes(b.cellIndex)) {
      b.busted = true;
      b.payoutCC = 0n;
      meta.streak = 0;
      // Losing on a real bet doesn't burn cans, but loses streak.
      // Auto-bet outcomes also reset cans + streak.
      if (b.isAutoBet) {
        meta.livesRemaining = MAX_LIVES;
      }
    } else {
      b.busted = false;
      b.payoutCC = (b.betCC * BigInt(Math.round(b.multiplier * 100))) / 100n;
      meta.streak += 1;
      meta.livesRemaining = MAX_LIVES;
      emitLiveDrop(b);
      if (b.isAutoBet) {
        // Auto-bet that survives: end of cycle, reset to fresh state.
        meta.streak = 0;
        meta.livesRemaining = MAX_LIVES;
      }
      // Skin-mode win: credit a random skin from the live pool whose price
      // sits near the CC payout. Fire-and-forget; populates `wonSkin` on the
      // bettor row once Supabase responds (well within the reveal+settled
      // window the client is polling).
      if (b.mode === 'skin' && b.payoutCC > 0n) {
        const target = b;
        const ref = `lava:${cur.roundId}:${b.playerId}`;
        void creditRandomSkinForPayout(b.playerId, b.payoutCC, 'lava', ref)
          .then((credited) => {
            target.wonSkin = credited;
          })
          .catch(() => {
            // pool insert failed; client will simply not see a wonSkin
          });
      }
    }
    b.settled = true;
    meta.lastBetRoundId = cur.roundId;
  }

  cur.phase = 'reveal';
  cur.phaseStartedAt = Date.now();
}

function finalizeRound(cur: RoundState, r: RoomState): void {
  cur.phase = 'settled';
  cur.phaseStartedAt = Date.now();
  if (cur.currentLayout) {
    r.history.unshift({
      roundId: cur.roundId,
      layout: cur.currentLayout,
      revealedServerSeed: cur.serverSeed,
      nonce: cur.nonce,
    });
    if (r.history.length > 60) r.history.length = 60;
  }
}

function applySkipPenalties(cur: RoundState, r: RoomState): void {
  // Any player with streak > 0 who did NOT bet this round burns one can.
  for (const meta of r.players.values()) {
    if (meta.isBot) continue;
    if (cur.bettors.has(meta.playerId)) continue;
    if (meta.streak <= 0) continue;
    if (meta.livesRemaining > 0) {
      meta.livesRemaining -= 1;
    }
    // If they hit 0 here, the NEXT round's tick will place a forced auto-bet
    // for them via addForcedBetsForBrokeCans. We don't auto-bet immediately
    // because they might still place a bet of their own.
  }
}

function addForcedBetsForBrokeCans(cur: RoundState, r: RoomState): void {
  // Just before reveal: any human player who has streak > 0, livesRemaining 0,
  // and did NOT place a bet → server forces a min-bet on a random cell.
  for (const meta of r.players.values()) {
    if (meta.isBot) continue;
    if (cur.bettors.has(meta.playerId)) continue;
    if (meta.streak <= 0) continue;
    if (meta.livesRemaining > 0) continue;
    const cellIndex = Math.floor(Math.random() * BOARD_SIZE);
    cur.bettors.set(meta.playerId, {
      playerId: meta.playerId,
      username: meta.username,
      avatarColor: meta.avatarColor,
      isBot: false,
      betCC: FORCED_AUTO_BET_CC,
      cellIndex,
      isAutoBet: true,
      multiplier: 1,
      busted: false,
      payoutCC: 0n,
      settled: false,
      mode: 'cc',
      sourceInventoryId: null,
      wonSkin: null,
    });
  }
}

function ensurePlayerMeta(
  r: RoomState,
  playerId: string,
  username: string,
  avatarColor: string,
  isBot: boolean,
): PlayerMeta {
  let meta = r.players.get(playerId);
  if (meta) return meta;
  meta = {
    playerId,
    username,
    avatarColor,
    isBot,
    streak: 0,
    livesRemaining: MAX_LIVES,
    lastBetRoundId: null,
  };
  r.players.set(playerId, meta);
  return meta;
}

function emitLiveDrop(b: BettorState): void {
  const net = b.payoutCC - b.betCC;
  if (net <= 0n) return;
  pushLiveDrop({
    playerId: b.playerId,
    username: b.username,
    gameType: 'lava',
    outcomeLabel: `${b.multiplier.toFixed(2)}×`,
    multiplier: b.multiplier,
    netCC: net.toString(),
    payoutCC: b.payoutCC.toString(),
  });
}

// ============================================================================
// Mutations
// ============================================================================

export interface PlaceBetInput {
  playerId: string;
  username: string;
  isGuest: boolean;
  mode: BetMode;
  /** Required in `cc` mode. Ignored in `skin` mode (stake is taken from the
   *  source skin's value). */
  betCC: bigint;
  cellIndex: number;
  /** Required in `skin` mode. The single inventory row consumed for the wager. */
  sourceInventoryId?: string;
}

export interface PlaceBetResult {
  ok: true;
  roundId: number;
  bettors: number;
  /** Effective stake CC (echoed for the client — in skin mode this comes from
   *  the source skin's value, not the request). */
  betCC: string;
}

export async function placeBet(input: PlaceBetInput): Promise<PlaceBetResult> {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  if (cur.phase !== 'betting') {
    throw new Error('Bahis fazı kapalı, sonraki round\'u bekle.');
  }
  if (cur.bettors.has(input.playerId)) {
    throw new Error('Bu round için zaten bahis koydun.');
  }
  if (
    !Number.isInteger(input.cellIndex) ||
    input.cellIndex < 0 ||
    input.cellIndex >= BOARD_SIZE
  ) {
    throw new Error('Geçersiz hücre seçimi.');
  }

  if (input.mode === 'skin' && input.isGuest) {
    throw new Error('Skin ile bahis koymak için giriş yap.');
  }
  if (input.mode === 'skin' && !input.sourceInventoryId) {
    throw new Error('Skin bahsi için kaynak skin seçilmedi.');
  }

  let effectiveBetCC: bigint;
  if (input.mode === 'cc') {
    if (input.betCC < MIN_BET_CC) throw new Error('En düşük bahis $0.10.');
    if (input.betCC > MAX_BET_CC) throw new Error('Bahis üst sınırı aşıldı.');
    effectiveBetCC = input.betCC;
  } else {
    const src = await loadSourceSkin(input.playerId, input.sourceInventoryId!);
    if (src.valueCC < MIN_BET_CC) {
      throw new Error('Kaynak skin değeri minimum bahisin altında.');
    }
    if (src.valueCC > MAX_BET_CC) {
      throw new Error('Kaynak skin değeri maksimum bahisi aşıyor.');
    }
    await consumeSourceSkin(
      input.playerId,
      input.sourceInventoryId!,
      `lava:${cur.roundId}:${input.playerId}`,
    );
    effectiveBetCC = src.valueCC;
  }

  const avatarColor = avatarColorFor(input.playerId);
  ensurePlayerMeta(r, input.playerId, input.username, avatarColor, false);

  cur.bettors.set(input.playerId, {
    playerId: input.playerId,
    username: input.username,
    avatarColor,
    isBot: false,
    betCC: effectiveBetCC,
    cellIndex: input.cellIndex,
    isAutoBet: false,
    multiplier: 1,
    busted: false,
    payoutCC: 0n,
    settled: false,
    mode: input.mode,
    sourceInventoryId: input.mode === 'skin' ? input.sourceInventoryId ?? null : null,
    wonSkin: null,
  });
  return {
    ok: true,
    roundId: cur.roundId,
    bettors: cur.bettors.size,
    betCC: effectiveBetCC.toString(),
  };
}

// ============================================================================
// Bots
// ============================================================================

const BOT_NAMES = [
  'AslanK', 'NeoX', 'Pixie', 'ZeroQ', 'KasimP', 'Nova',
  'Spectre', 'Volt', 'Onyx', 'Mira', 'Hex', 'Crimson',
];

const AVATAR_COLORS = [
  '#f59e3b', '#3b9cf5', '#f56b3b', '#86d935', '#a855f7',
  '#ec4899', '#14b8a6', '#eab308', '#06b6d4', '#f43f5e',
];

function avatarColorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]!;
}

/**
 * Adds bot bets incrementally throughout the betting phase so the lobby
 * appears populated from second 1, not all at the end. Each bot has a
 * scheduled arrival time (deterministic per round) and is added the moment
 * elapsedMs crosses that threshold.
 */
function addBotsBetsIncremental(cur: RoundState, elapsedMs: number): void {
  // Plan the bots ONCE per round, stash on the round state.
  const plan = ensureBotPlan(cur);
  for (const bot of plan) {
    if (elapsedMs < bot.arrivalMs) continue;
    if (cur.bettors.has(bot.playerId)) continue;
    cur.bettors.set(bot.playerId, {
      playerId: bot.playerId,
      username: bot.username,
      avatarColor: avatarColorFor(bot.playerId),
      isBot: true,
      betCC: bot.betCC,
      cellIndex: bot.cellIndex,
      isAutoBet: false,
      multiplier: 1,
      busted: false,
      payoutCC: 0n,
      settled: false,
      mode: 'cc',
      sourceInventoryId: null,
      wonSkin: null,
    });
  }
}

interface BotPlanEntry {
  playerId: string;
  username: string;
  betCC: bigint;
  cellIndex: number;
  arrivalMs: number;
}

const botPlanCache = new WeakMap<RoundState, BotPlanEntry[]>();

function ensureBotPlan(cur: RoundState): BotPlanEntry[] {
  const cached = botPlanCache.get(cur);
  if (cached) return cached;
  const target = 4 + Math.floor(Math.random() * 4); // 4-7 bots
  const plan: BotPlanEntry[] = [];
  for (let i = 0; i < target; i++) {
    const name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)]!;
    plan.push({
      playerId: `bot-${cur.roundId}-${i}-${name}`,
      username: name,
      betCC: [50n, 100n, 250n, 500n, 1000n, 2500n][Math.floor(Math.random() * 6)]!,
      cellIndex: Math.floor(Math.random() * BOARD_SIZE),
      // Arrivals spread across first 8 seconds of the 10-second betting phase
      arrivalMs: Math.floor(Math.random() * 8000),
    });
  }
  botPlanCache.set(cur, plan);
  return plan;
}

// ============================================================================
// Snapshot
// ============================================================================

export interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: BettorSerialised[];
  /** Lava cell indices — only revealed at reveal/settled phase. */
  currentLayout: LavaLayout | null;
  /** How many cells will turn to lava this round. Announced from betting onwards. */
  lavaCountThisRound: number;
  /** Base multiplier for this round (announced from betting). */
  baseMultiplier: number;
  /** Deterministic shuffled reveal order — clients use this to animate cells one
   *  by one in the same sequence as everyone else. */
  revealOrder: number[];
  history: { roundId: number; layout: LavaLayout }[];
  revealedServerSeed: string | null;
  timings: { bettingMs: number; revealMs: number; settledMs: number };
  playerMeta: Record<string, PlayerMetaSerialised>;
}

export function snapshot(): Snapshot {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  // Deterministic shuffle from the serverSeed so all clients animate in the
  // same order without needing extra coordination.
  const revealOrder = deterministicShuffle(BOARD_SIZE, cur.serverSeed);
  return {
    roundId: cur.roundId,
    phase: cur.phase,
    phaseStartedAt: cur.phaseStartedAt,
    serverSeedHash: cur.serverSeedHash,
    nonce: cur.nonce,
    bettors: Array.from(cur.bettors.values()).map(serialiseBettor),
    currentLayout: cur.phase === 'reveal' || cur.phase === 'settled' ? cur.currentLayout : null,
    lavaCountThisRound: cur.currentLayout?.lavaCount ?? 0,
    baseMultiplier: cur.baseMultiplier,
    revealOrder,
    history: r.history.slice(0, 30).map((h) => ({ roundId: h.roundId, layout: h.layout })),
    revealedServerSeed: cur.phase === 'settled' ? cur.serverSeed : null,
    timings: TIMINGS,
    playerMeta: Object.fromEntries(
      Array.from(r.players.entries()).map(([id, m]) => [
        id,
        { playerId: id, streak: m.streak, livesRemaining: m.livesRemaining },
      ]),
    ),
  };
}

/** xorshift-based shuffle seeded from a hex serverSeed; deterministic. */
function deterministicShuffle(n: number, seedHex: string): number[] {
  let state = 0;
  for (let i = 0; i < Math.min(seedHex.length, 16); i++) {
    state = ((state << 5) - state + seedHex.charCodeAt(i)) >>> 0;
  }
  if (state === 0) state = 0xdeadbeef;
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    const j = state % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function serialiseBettor(b: BettorState): BettorSerialised {
  return {
    playerId: b.playerId,
    username: b.username,
    avatarColor: b.avatarColor,
    isBot: b.isBot,
    betCC: b.betCC.toString(),
    cellIndex: b.cellIndex,
    isAutoBet: b.isAutoBet,
    multiplier: b.multiplier,
    busted: b.busted,
    payoutCC: b.payoutCC.toString(),
    settled: b.settled,
    mode: b.mode,
    wonSkin: b.wonSkin === null ? null : {
      id: b.wonSkin.id,
      inventoryId: b.wonSkin.inventoryId,
      name: b.wonSkin.name,
      imageUrl: b.wonSkin.imageUrl,
      rarity: b.wonSkin.rarity,
      priceCC: b.wonSkin.priceCC.toString(),
    },
  };
}

export const TIMINGS = {
  bettingMs: BETTING_DURATION_MS,
  revealMs: REVEAL_DURATION_MS,
  settledMs: SETTLED_DURATION_MS,
} as const;

export { BOARD_SIZE };
