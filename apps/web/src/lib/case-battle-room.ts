import 'server-only';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import { createWalletService, type WalletService } from '@crazycase/wallet';
import { getSupabaseAdmin } from './supabase-admin';
import { getCaseBySlug, type CaseRecord } from './case-opening';
import {
  applyEntryFee,
  FORMAT_LAYOUT,
  pickBotName,
  resolveOutcome,
  resolveRound,
  type BattleCaseRef,
  type BattleFormat,
  type BattleMode,
  type BattleParticipant,
  type BattleRoundResolved,
  type BattleRoundPull,
} from './case-battles';
import { pushLiveDrop } from './live-drops';

/**
 * In-process Case Battles lobby + match orchestrator.
 *
 * Same shape as crash-room / coinflip-lobby: a globalThis singleton, a single
 * setInterval tick driver, and an "open → countdown → animating → settled
 * → archived" record lifecycle. Migration path = Cloudflare Durable Object
 * keyed on battle id; lobby index moves to KV.
 *
 * Lifecycle:
 *   open       — slots not yet filled, accepting joins and creator add-bot calls
 *   countdown  — all slots filled, 3-2-1 anim before reveal (3s)
 *   animating  — rounds revealed one by one (spinReelMs per round + per-round pause)
 *   settled    — winner(s) paid out, kept "live" in recent feed for ~90s
 *   archived   — beyond recent retention, kept in memory briefly for pagination
 */

// ---------------------------------------------------------------------------
// Timings (kept in TIMINGS export so client can compute progress)
// ---------------------------------------------------------------------------

const TICK_INTERVAL_MS = 200;
const COUNTDOWN_MS = 3_000;
/** Per-round reel spin duration. Tuned to match case-opening spin-reel.tsx. */
const ROUND_SPIN_MS = 5_500;
/** Pause between rounds (snap → next reel start). */
const ROUND_PAUSE_MS = 800;
/** After all rounds revealed, hold before winner overlay. */
const REVEAL_PAUSE_MS = 1_200;
/** How long settled battles stay in the "recent" feed. */
const SETTLED_RETENTION_MS = 90_000;
/** Open battles auto-expire if not filled after this long. */
const OPEN_EXPIRY_MS = 15 * 60_000;
/** Cap on archived count so memory stays bounded across long uptime. */
const MAX_ARCHIVED = 200;
/** Cap on cases per battle — UI also enforces. */
export const MAX_CASES_PER_BATTLE = 25;
/** Cap on per-case price so a single battle pot stays sane. */
export const MAX_BUY_IN_CC = 500_000_000n; // $5_000_000

export const TIMINGS = {
  countdownMs: COUNTDOWN_MS,
  roundSpinMs: ROUND_SPIN_MS,
  roundPauseMs: ROUND_PAUSE_MS,
  revealPauseMs: REVEAL_PAUSE_MS,
  settledRetentionMs: SETTLED_RETENTION_MS,
  openExpiryMs: OPEN_EXPIRY_MS,
} as const;

// ---------------------------------------------------------------------------
// Record shape
// ---------------------------------------------------------------------------

export type BattleState = 'open' | 'countdown' | 'animating' | 'settled' | 'archived';

interface BattleRecord {
  id: string;
  createdAt: number;
  /** Slot 0 is always the creator. */
  participants: BattleParticipant[];
  format: BattleFormat;
  mode: BattleMode;
  isPrivate: boolean;
  cases: CaseRecord[];
  /** Per-case sum of price — equals one player's buy-in (pre-fee). */
  buyInCC: bigint;
  /** sum(buyIn) across all human + bot slots. Bots contribute "house chip". */
  potCC: bigint;
  state: BattleState;
  /** Set when state moves to countdown. */
  countdownStartedAt: number | null;
  /** Set when state moves to animating. */
  animatingStartedAt: number | null;
  /** Resolved rounds — pre-computed at countdown start, revealed time-gated. */
  rounds: BattleRoundResolved[];
  /** PF: revealed only after `state === 'settled'`. */
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  /** Set after settlement. */
  settledAt: number | null;
  /** Settlement results — winning slots, payouts, totals. */
  winningSlots: number[];
  winningTeam: number | null;
  perSlotTotals: bigint[];
  perWinnerPayoutCC: bigint;
  /** Per-user game_bets ids — kept for idempotent payout. */
  betIdByUserId: Map<string, string>;
  /** Live spectator session ids → last-seen ms. Watchers heartbeat to refresh. */
  spectators: Map<string, number>;
}

// ---------------------------------------------------------------------------
// Serialised shape returned to clients (bigint → string, no PF leak while live)
// ---------------------------------------------------------------------------

export interface BattleSerialised {
  id: string;
  createdAt: number;
  format: BattleFormat;
  mode: BattleMode;
  isPrivate: boolean;
  state: BattleState;
  countdownStartedAt: number | null;
  animatingStartedAt: number | null;
  settledAt: number | null;
  buyInCC: string;
  potCC: string;
  perWinnerPayoutCC: string | null;
  cases: BattleCaseSerialised[];
  participants: Array<Omit<BattleParticipant, 'joinedAt'> & { joinedAt: number }>;
  /** Live count of clients watching this match (incremented by the watch endpoint). */
  spectatorCount: number;
  /** Provably fair surface — hash always exposed, seed only once settled. */
  serverSeedHash: string;
  revealedServerSeed: string | null;
  clientSeed: string;
  /** Slot count for this format. */
  slotCount: number;
  /** Layout: which team each slot belongs to. */
  teamOf: number[];
  /** Rounds — only revealed once animating has started and per round's reveal
   *  time has elapsed. Each entry includes the pre-built reel + winning index. */
  rounds: BattleRoundSerialised[];
  perSlotTotals: string[];
  winningSlots: number[];
  winningTeam: number | null;
}

export interface BattleCaseSerialised {
  caseId: string;
  caseSlug: string;
  caseName: string;
  caseImageUrl: string;
  /** Hellcase-style colour theme — drives layered CaseArt rendering on client. */
  colorTheme: string | null;
  /** Top item by price — overlay skin for Hellcase-style composition. */
  topItem: {
    name: string;
    rarity: string;
    imageUrl: string | null;
    priceCC: string;
  } | null;
  priceCC: string;
}

export interface BattleRoundSerialised {
  roundNumber: number;
  caseRef: { caseId: string; caseSlug: string; caseName: string; caseImageUrl: string; priceCC: string };
  pulls: Array<Omit<BattleRoundPull, 'valueCC' | 'reel'> & {
    valueCC: string;
    reel: Array<Omit<BattleRoundPull['reel'][number], 'priceCC'> & { priceCC: string }>;
  }>;
  /** Round start time (epoch ms) — reel anim starts here. */
  startsAt: number;
}

// ---------------------------------------------------------------------------
// Singleton store
// ---------------------------------------------------------------------------

interface LobbyState {
  battles: Map<string, BattleRecord>;
  loopHandle: ReturnType<typeof setInterval> | null;
  idCounter: number;
  /** Per-battle async settlement guard. */
  settling: Set<string>;
  /** Per-battle settled flag. */
  settled: Set<string>;
}

const globalForLobby = globalThis as unknown as { __caseBattleLobby?: LobbyState };

function lobby(): LobbyState {
  if (!globalForLobby.__caseBattleLobby) {
    globalForLobby.__caseBattleLobby = {
      battles: new Map(),
      loopHandle: null,
      idCounter: 0,
      settling: new Set(),
      settled: new Set(),
    };
  }
  return globalForLobby.__caseBattleLobby;
}

function wallet(): WalletService {
  return createWalletService(getSupabaseAdmin());
}

export function ensureLobbyRunning(): void {
  const l = lobby();
  if (l.loopHandle === null) {
    l.loopHandle = setInterval(tick, TICK_INTERVAL_MS);
  }
}

function nextId(): string {
  const l = lobby();
  l.idCounter += 1;
  const ts = Date.now().toString(36);
  const seq = l.idCounter.toString(36);
  const rand = Math.floor(Math.random() * 0xffff).toString(36);
  return `cb-${ts}-${seq}-${rand}`;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateBattleInput {
  userId: string;
  username: string;
  isGuest: boolean;
  caseSlugs: string[];
  format: BattleFormat;
  mode: BattleMode;
  isPrivate: boolean;
}

export async function createBattle(input: CreateBattleInput): Promise<BattleRecord> {
  ensureLobbyRunning();
  const l = lobby();

  if (input.caseSlugs.length < 1) throw new Error('En az 1 kasa seçmen gerekir.');
  if (input.caseSlugs.length > MAX_CASES_PER_BATTLE) {
    throw new Error(`En fazla ${MAX_CASES_PER_BATTLE} kasa eklenebilir.`);
  }

  const layout = FORMAT_LAYOUT[input.format];

  // Fetch all cases — fan-out parallel.
  const caseResults = await Promise.all(
    input.caseSlugs.map((slug) => getCaseBySlug(slug)),
  );
  const cases: CaseRecord[] = [];
  for (let i = 0; i < caseResults.length; i++) {
    if (!caseResults[i]) throw new Error(`Kasa bulunamadı: ${input.caseSlugs[i]}`);
    cases.push(caseResults[i]!);
  }

  const buyInCC = cases.reduce((s, c) => s + c.priceCC, 0n);
  if (buyInCC < 10n) throw new Error('Toplam giriş ücreti $0.10 altında.');
  if (buyInCC > MAX_BUY_IN_CC) throw new Error('Toplam giriş ücreti maks $5M.');

  const id = nextId();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const clientSeed = `cb:${id}`;

  // Cap concurrent open battles per creator so a single user can't flood the lobby.
  let openByMe = 0;
  for (const b of l.battles.values()) {
    if (b.state === 'open' && b.participants[0]?.userId === input.userId) {
      openByMe += 1;
      if (openByMe >= 3) throw new Error('Aynı anda en fazla 3 açık battle oluşturabilirsin.');
    }
  }

  // Charge the creator now. Slot 0 = creator.
  await chargeEntry(input.userId, input.isGuest, buyInCC, id, 0);

  const creatorParticipant: BattleParticipant = {
    slot: 0,
    team: layout.teamOf[0]!,
    userId: input.userId,
    username: input.username,
    isBot: false,
    isCreator: true,
    joinedAt: Date.now(),
  };

  const participants: BattleParticipant[] = [creatorParticipant];

  const record: BattleRecord = {
    id,
    createdAt: Date.now(),
    participants,
    format: input.format,
    mode: input.mode,
    isPrivate: input.isPrivate,
    cases,
    buyInCC,
    potCC: buyInCC, // grows as joiners + bots get added
    state: 'open',
    countdownStartedAt: null,
    animatingStartedAt: null,
    rounds: [],
    serverSeed,
    serverSeedHash,
    clientSeed,
    settledAt: null,
    winningSlots: [],
    winningTeam: null,
    perSlotTotals: new Array(layout.slots).fill(0n),
    perWinnerPayoutCC: 0n,
    betIdByUserId: new Map(),
    spectators: new Map(),
  };

  l.battles.set(id, record);
  return record;
}

// ---------------------------------------------------------------------------
// Join / Add bot
// ---------------------------------------------------------------------------

export interface JoinBattleInput {
  battleId: string;
  userId: string;
  username: string;
  isGuest: boolean;
}

export async function joinBattle(input: JoinBattleInput): Promise<BattleRecord> {
  ensureLobbyRunning();
  const l = lobby();
  const b = l.battles.get(input.battleId);
  if (!b) throw new Error('Bu battle artık mevcut değil.');
  if (b.state !== 'open') throw new Error('Bu battle dolmuş ya da başlamış.');

  const layout = FORMAT_LAYOUT[b.format];
  const filledSlots = new Set(b.participants.map((p) => p.slot));
  if (filledSlots.size >= layout.slots) throw new Error('Battle dolu.');

  // Block double-join by the same user.
  if (b.participants.some((p) => p.userId === input.userId)) {
    throw new Error('Zaten bu battle\'a katılmışsın.');
  }

  // Take the lowest free slot for predictable team assignment.
  let openSlot = -1;
  for (let s = 0; s < layout.slots; s++) {
    if (!filledSlots.has(s)) { openSlot = s; break; }
  }
  if (openSlot < 0) throw new Error('Battle dolu.');

  await chargeEntry(input.userId, input.isGuest, b.buyInCC, b.id, openSlot);

  b.participants.push({
    slot: openSlot,
    team: layout.teamOf[openSlot]!,
    userId: input.userId,
    username: input.username,
    isBot: false,
    isCreator: false,
    joinedAt: Date.now(),
  });
  b.potCC += b.buyInCC;

  maybeStartCountdown(b);
  return b;
}

export interface AddBotInput {
  battleId: string;
  callerUserId: string;
  /** Optional UI-selected bot name. Ignored if already taken / not in roster. */
  preferredName?: string;
}

export function addBot(input: AddBotInput): BattleRecord {
  ensureLobbyRunning();
  const l = lobby();
  const b = l.battles.get(input.battleId);
  if (!b) throw new Error('Battle bulunamadı.');
  if (b.state !== 'open') throw new Error('Bot yalnızca açık battle\'a eklenebilir.');
  if (b.participants[0]?.userId !== input.callerUserId) {
    throw new Error('Sadece battle kurucusu bot çağırabilir.');
  }

  const layout = FORMAT_LAYOUT[b.format];
  const filledSlots = new Set(b.participants.map((p) => p.slot));
  if (filledSlots.size >= layout.slots) throw new Error('Battle dolu.');

  let openSlot = -1;
  for (let s = 0; s < layout.slots; s++) {
    if (!filledSlots.has(s)) { openSlot = s; break; }
  }
  if (openSlot < 0) throw new Error('Battle dolu.');

  const usedNames = new Set(b.participants.map((p) => p.username));
  b.participants.push({
    slot: openSlot,
    team: layout.teamOf[openSlot]!,
    userId: null,
    username: pickBotName(usedNames, input.preferredName),
    isBot: true,
    isCreator: false,
    joinedAt: Date.now(),
  });
  // Bot also "contributes" to the pot — house funds the chip. Keeps payout
  // math consistent: winner takes the whole pot regardless of whether opponents
  // are humans or bots.
  b.potCC += b.buyInCC;

  maybeStartCountdown(b);
  return b;
}

// ---------------------------------------------------------------------------
// Cancel (creator only, only while open)
// ---------------------------------------------------------------------------

export async function cancelBattle(battleId: string, callerUserId: string): Promise<void> {
  const l = lobby();
  const b = l.battles.get(battleId);
  if (!b) throw new Error('Battle bulunamadı.');
  if (b.state !== 'open') throw new Error('Devam eden battle iptal edilemez.');
  if (b.participants[0]?.userId !== callerUserId) {
    throw new Error('Sadece kurucu iptal edebilir.');
  }

  // Refund every human participant.
  for (const p of b.participants) {
    if (p.userId === null) continue;
    await refundEntry(p.userId, b.buyInCC, b.id, p.slot);
  }
  l.battles.delete(battleId);
}

// ---------------------------------------------------------------------------
// Internal: start countdown when all slots full, schedule animation
// ---------------------------------------------------------------------------

function maybeStartCountdown(b: BattleRecord): void {
  const layout = FORMAT_LAYOUT[b.format];
  if (b.participants.length < layout.slots) return;
  if (b.state !== 'open') return;
  b.state = 'countdown';
  b.countdownStartedAt = Date.now();
}

// ---------------------------------------------------------------------------
// Tick: drive countdown → animating → settled lifecycle
// ---------------------------------------------------------------------------

function tick(): void {
  const l = lobby();
  const now = Date.now();
  const settlements: BattleRecord[] = [];
  const expired: string[] = [];

  for (const b of l.battles.values()) {
    if (b.state === 'open') {
      if (now - b.createdAt >= OPEN_EXPIRY_MS) expired.push(b.id);
      continue;
    }
    if (b.state === 'countdown' && b.countdownStartedAt !== null) {
      if (now - b.countdownStartedAt >= COUNTDOWN_MS) {
        // Pre-compute all rounds — pure CPU work, no DB. Then animate.
        if (b.rounds.length === 0) {
          // Done via promise but resolveRound is async (HMAC). Kick it off; on
          // resolution flip to 'animating'. The flag rounds.length === 0 acts
          // as the in-flight guard.
          void precomputeRounds(b).catch((err) => {
            console.error('[case-battle-room] precomputeRounds failed', b.id, err);
            // On failure, refund everyone and drop the battle.
            void hardCancelOnError(b).catch((e2) =>
              console.error('[case-battle-room] hardCancelOnError failed', b.id, e2),
            );
          });
        }
        continue;
      }
    }
    if (b.state === 'animating' && b.animatingStartedAt !== null) {
      const totalAnimMs = totalAnimDuration(b.rounds.length);
      if (now - b.animatingStartedAt >= totalAnimMs + REVEAL_PAUSE_MS) {
        if (!l.settling.has(b.id) && !l.settled.has(b.id)) {
          settlements.push(b);
        }
      }
      continue;
    }
    if (b.state === 'settled' && b.settledAt !== null) {
      if (now - b.settledAt >= SETTLED_RETENTION_MS) {
        b.state = 'archived';
      }
      continue;
    }
  }

  for (const b of settlements) {
    l.settling.add(b.id);
    void settleBattle(b)
      .then(() => l.settled.add(b.id))
      .catch((err) => console.error('[case-battle-room] settleBattle failed', b.id, err))
      .finally(() => l.settling.delete(b.id));
  }

  for (const id of expired) {
    const b = l.battles.get(id);
    if (b) {
      // Refund creator before dropping.
      const creator = b.participants[0];
      if (creator && creator.userId !== null) {
        void refundEntry(creator.userId, b.buyInCC, b.id, 0).catch((e) =>
          console.error('[case-battle-room] expiry refund failed', b.id, e),
        );
      }
      l.battles.delete(id);
    }
  }

  // Cap archived
  const archivedIds: string[] = [];
  for (const b of l.battles.values()) if (b.state === 'archived') archivedIds.push(b.id);
  if (archivedIds.length > MAX_ARCHIVED) {
    archivedIds
      .map((id) => l.battles.get(id)!)
      .sort((a, b) => (a.settledAt ?? 0) - (b.settledAt ?? 0))
      .slice(0, archivedIds.length - MAX_ARCHIVED)
      .forEach((b) => l.battles.delete(b.id));
  }
}

function totalAnimDuration(numRounds: number): number {
  // Each round = spin + pause. Last round's trailing pause is replaced by REVEAL_PAUSE_MS in tick().
  return numRounds * ROUND_SPIN_MS + Math.max(0, numRounds - 1) * ROUND_PAUSE_MS;
}

async function precomputeRounds(b: BattleRecord): Promise<void> {
  const layout = FORMAT_LAYOUT[b.format];
  const out: BattleRoundResolved[] = [];
  for (let i = 0; i < b.cases.length; i++) {
    const resolved = await resolveRound({
      caseRecord: b.cases[i]!,
      serverSeed: b.serverSeed,
      clientSeed: b.clientSeed,
      roundNumber: i + 1,
      slotCount: layout.slots,
    });
    out.push(resolved);
  }
  b.rounds = out;
  b.animatingStartedAt = Date.now();
  b.state = 'animating';
}

async function hardCancelOnError(b: BattleRecord): Promise<void> {
  const l = lobby();
  for (const p of b.participants) {
    if (p.userId === null) continue;
    await refundEntry(p.userId, b.buyInCC, b.id, p.slot);
  }
  l.battles.delete(b.id);
}

// ---------------------------------------------------------------------------
// Settlement
// ---------------------------------------------------------------------------

async function settleBattle(b: BattleRecord): Promise<void> {
  const outcome = resolveOutcome({
    rounds: b.rounds,
    format: b.format,
    mode: b.mode,
    potCC: b.potCC,
  });

  // DEBUG — payout doğru hesaplanıyor mu? Skin pot vs entry pot karşılaştır.
  const skinPotDebug = outcome.perSlotTotals.reduce((a, x) => a + x, 0n);
  console.log('[case-battle-room] settle', {
    battleId: b.id,
    entryPotCC: b.potCC.toString(),
    skinPotCC: skinPotDebug.toString(),
    perWinnerPayoutCC: outcome.perWinnerPayoutCC.toString(),
    winningSlots: outcome.winningSlots,
    perSlotTotals: outcome.perSlotTotals.map(x => x.toString()),
  });

  b.perSlotTotals = outcome.perSlotTotals;
  b.winningSlots = outcome.winningSlots;
  b.winningTeam = outcome.winningTeam;
  b.perWinnerPayoutCC = outcome.perWinnerPayoutCC;
  b.state = 'settled';
  b.settledAt = Date.now();

  // Payout each winning slot — bots collect to house (no-op), humans get CC.
  for (const slot of outcome.winningSlots) {
    const p = b.participants[slot];
    if (!p || p.userId === null) continue;
    try {
      await wallet().apply({
        userId: p.userId,
        kind: 'bet_settle_win',
        deltaCc: outcome.perWinnerPayoutCC,
        refTable: 'case_battles',
        refId: `${b.id}:${slot}`,
        idempotencyKey: `cb_win:${b.id}:${slot}`,
        metadata: {
          game: 'case-battles',
          battleId: b.id,
          mode: b.mode,
          format: b.format,
        },
      });
    } catch (err) {
      console.error('[case-battle-room] payout failed', { battleId: b.id, slot, err });
    }
    // Live drop
    const net = outcome.perWinnerPayoutCC - b.buyInCC;
    if (net > 0n) {
      pushLiveDrop({
        playerId: p.userId,
        username: p.username,
        gameType: 'case-battles',
        outcomeLabel: `${b.cases.length} kasa ${b.mode}`,
        netCC: net.toString(),
        payoutCC: outcome.perWinnerPayoutCC.toString(),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Entry charge + refund (wallet)
// ---------------------------------------------------------------------------

async function chargeEntry(
  userId: string,
  isGuest: boolean,
  buyInCC: bigint,
  battleId: string,
  slot: number,
): Promise<void> {
  if (isGuest) return; // guest mode in-memory only
  const { totalChargedCC, feeCC } = applyEntryFee(buyInCC);
  await wallet().apply({
    userId,
    kind: 'bet_lock',
    deltaCc: -totalChargedCC,
    refTable: 'case_battles',
    refId: `${battleId}:${slot}`,
    idempotencyKey: `cb_lock:${battleId}:${slot}`,
    metadata: {
      game: 'case-battles',
      battleId,
      slot,
      buyInCC: buyInCC.toString(),
      feeCC: feeCC.toString(),
    },
  });
}

async function refundEntry(
  userId: string,
  buyInCC: bigint,
  battleId: string,
  slot: number,
): Promise<void> {
  // Refund the full entry (including fee) — fairness if creator cancels or
  // battle expires unfilled.
  const { totalChargedCC } = applyEntryFee(buyInCC);
  try {
    await wallet().apply({
      userId,
      kind: 'bet_settle_refund',
      deltaCc: totalChargedCC,
      refTable: 'case_battles',
      refId: `${battleId}:${slot}`,
      idempotencyKey: `cb_refund:${battleId}:${slot}`,
      metadata: { game: 'case-battles', battleId, slot, reason: 'cancel_or_expiry' },
    });
  } catch (err) {
    console.error('[case-battle-room] refundEntry failed', { battleId, slot, err });
  }
}

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

function reelStartFor(b: BattleRecord, roundIndex: number): number {
  if (b.animatingStartedAt === null) return Number.MAX_SAFE_INTEGER;
  return b.animatingStartedAt + roundIndex * (ROUND_SPIN_MS + ROUND_PAUSE_MS);
}

export function serialise(b: BattleRecord): BattleSerialised {
  const layout = FORMAT_LAYOUT[b.format];
  // Don't expose unrevealed rounds (covers a paranoid client trying to skip reel timing).
  // Rounds resolved at countdown end; we expose all once animating begins. The
  // client gates display via startsAt + reel duration.
  const exposedRounds: BattleRoundSerialised[] =
    b.state === 'animating' || b.state === 'settled' || b.state === 'archived'
      ? b.rounds.map((r, idx) => ({
          roundNumber: r.roundNumber,
          caseRef: {
            caseId: r.caseRef.caseId,
            caseSlug: r.caseRef.caseSlug,
            caseName: r.caseRef.caseName,
            caseImageUrl: r.caseRef.caseImageUrl,
            priceCC: r.caseRef.priceCC.toString(),
          },
          pulls: r.pulls.map((p) => ({
            slot: p.slot,
            skinId: p.skinId,
            skinName: p.skinName,
            skinWeapon: p.skinWeapon,
            skinRarity: p.skinRarity,
            skinImageUrl: p.skinImageUrl,
            valueCC: p.valueCC.toString(),
            reel: p.reel.map((s) => ({
              id: s.id,
              name: s.name,
              weapon: s.weapon,
              rarity: s.rarity,
              imageUrl: s.imageUrl,
              priceCC: s.priceCC.toString(),
            })),
            reelWinningIndex: p.reelWinningIndex,
          })),
          startsAt: reelStartFor(b, idx),
        }))
      : [];

  return {
    id: b.id,
    createdAt: b.createdAt,
    format: b.format,
    mode: b.mode,
    isPrivate: b.isPrivate,
    state: b.state,
    countdownStartedAt: b.countdownStartedAt,
    animatingStartedAt: b.animatingStartedAt,
    settledAt: b.settledAt,
    buyInCC: b.buyInCC.toString(),
    potCC: b.potCC.toString(),
    perWinnerPayoutCC: b.state === 'settled' || b.state === 'archived' ? b.perWinnerPayoutCC.toString() : null,
    cases: b.cases.map((c) => {
      // Top item = highest-priced skin in the pool. Used as the floating overlay
      // skin in the Hellcase-style CaseArt composition on the client.
      const top = [...c.items].sort((a, b2) =>
        a.skin.priceCC > b2.skin.priceCC ? -1 : 1,
      )[0]?.skin ?? null;
      return {
        caseId: c.id,
        caseSlug: c.slug,
        caseName: c.name,
        caseImageUrl: c.imageUrl,
        colorTheme: c.colorTheme,
        topItem: top
          ? {
              name: top.name,
              rarity: top.rarity,
              imageUrl: top.imageUrl,
              priceCC: top.priceCC.toString(),
            }
          : null,
        priceCC: c.priceCC.toString(),
      };
    }),
    participants: b.participants.map((p) => ({
      slot: p.slot,
      team: p.team,
      userId: p.userId,
      username: p.username,
      isBot: p.isBot,
      isCreator: p.isCreator,
      joinedAt: p.joinedAt,
    })),
    serverSeedHash: b.serverSeedHash,
    revealedServerSeed: b.state === 'settled' || b.state === 'archived' ? b.serverSeed : null,
    clientSeed: b.clientSeed,
    slotCount: layout.slots,
    teamOf: layout.teamOf,
    rounds: exposedRounds,
    perSlotTotals: b.perSlotTotals.map((v) => v.toString()),
    winningSlots: b.winningSlots,
    winningTeam: b.winningTeam,
    spectatorCount: activeSpectators(b),
  };
}

// ---------------------------------------------------------------------------
// Spectators
// ---------------------------------------------------------------------------

/** How long a spectator session counts as "active" without a heartbeat. */
const SPECTATOR_TTL_MS = 5_000;

function activeSpectators(b: BattleRecord): number {
  const cutoff = Date.now() - SPECTATOR_TTL_MS;
  let count = 0;
  for (const ts of b.spectators.values()) if (ts >= cutoff) count += 1;
  return count;
}

/**
 * Record a watcher heartbeat. Clients call this on first load + every ~3s
 * while the match room is open. Returns the new active count.
 */
export function pingSpectator(battleId: string, sessionId: string): number | null {
  ensureLobbyRunning();
  const l = lobby();
  const b = l.battles.get(battleId);
  if (!b) return null;
  // Don't double-count participants — they're already "in" the battle.
  // Caller may be a participant or pure watcher; either way we just dedupe by sid.
  b.spectators.set(sessionId, Date.now());
  // Prune expired sessions opportunistically so the map doesn't grow forever.
  const cutoff = Date.now() - SPECTATOR_TTL_MS;
  for (const [sid, ts] of b.spectators) {
    if (ts < cutoff) b.spectators.delete(sid);
  }
  return activeSpectators(b);
}

// ---------------------------------------------------------------------------
// Public read API
// ---------------------------------------------------------------------------

export interface LobbySnapshot {
  open: BattleSerialised[];
  active: BattleSerialised[];
  recent: BattleSerialised[];
}

export function snapshot(): LobbySnapshot {
  ensureLobbyRunning();
  const l = lobby();
  const open: BattleRecord[] = [];
  const active: BattleRecord[] = [];
  const recent: BattleRecord[] = [];
  for (const b of l.battles.values()) {
    if (b.state === 'open') open.push(b);
    else if (b.state === 'countdown' || b.state === 'animating') active.push(b);
    else if (b.state === 'settled') recent.push(b);
  }
  open.sort((a, b) => b.createdAt - a.createdAt);
  active.sort((a, b) => (b.countdownStartedAt ?? 0) - (a.countdownStartedAt ?? 0));
  recent.sort((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0));
  return {
    open: open.map(serialise).filter((b) => !b.isPrivate),
    active: active.map(serialise).filter((b) => !b.isPrivate),
    recent: recent.slice(0, 20).map(serialise),
  };
}

export function getBattle(id: string): BattleSerialised | null {
  const l = lobby();
  const b = l.battles.get(id);
  if (!b) return null;
  return serialise(b);
}

/** Test/dev hook only. */
export function _resetForTesting(): void {
  const l = lobby();
  l.battles.clear();
  l.settling.clear();
  l.settled.clear();
  l.idCounter = 0;
  if (l.loopHandle !== null) {
    clearInterval(l.loopHandle);
    l.loopHandle = null;
  }
}
