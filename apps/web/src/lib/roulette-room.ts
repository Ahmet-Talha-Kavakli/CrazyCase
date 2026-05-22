import 'server-only';
import { PAYOUT_MULTIPLIER, rouletteRoll, type RouletteColor } from '@crazycase/game-roulette';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { pushLiveDrop } from './live-drops';

const COLOR_LABEL: Record<RouletteColor, string> = { red: 'Kırmızı', black: 'Siyah', green: 'Yeşil' };

/**
 * Continuous Roulette room — server-side singleton game loop.
 *
 * Mirrors the architecture of the Crash room: a module-level singleton that
 * owns the phase clock and the current round's state. Production lifts this
 * into a Cloudflare Durable Object so state survives across processes and
 * WebSocket fan-out scales; the public API stays identical so the UI is
 * untouched.
 *
 * Phase loop:
 *   betting  (BETTING_DURATION_MS, ~10s)  → players may place bets on any colour
 *   spinning (SPINNING_DURATION_MS, ~5s)  → wheel animates onto the winning slot
 *   result   (RESULT_DURATION_MS, ~4s)    → reveal + history update + settle
 *   → next round
 */

const TICK_INTERVAL_MS = 100;
const BETTING_DURATION_MS = 10_000;
const SPINNING_DURATION_MS = 5_000;
const RESULT_DURATION_MS = 4_000;

export type Phase = 'betting' | 'spinning' | 'result';

interface BetsByColor {
  red: bigint;
  black: bigint;
  green: bigint;
}

export interface Bettor {
  playerId: string;
  username: string;
  betsByColor: BetsByColor;
  totalBet: bigint;
  totalPayout: bigint;
  settled: boolean;
}

export interface BettorSerialised {
  playerId: string;
  username: string;
  betsByColor: { red: string; black: string; green: string };
  totalBet: string;
  totalPayout: string;
  settled: boolean;
}

export interface HistoryEntry {
  roundId: number;
  winningSlot: number;
  winningColor: RouletteColor;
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
  winningSlot: number;
  winningColor: RouletteColor;
  rngRaw: string;
  bettors: Map<string, Bettor>;
}

interface RoomState {
  current: RoundState | null;
  history: HistoryEntry[];
  loopHandle: ReturnType<typeof setInterval> | null;
  initialising: Promise<void> | null;
}

// Module-level singleton. In Next.js dev with HMR this can occasionally reset;
// production replaces this module with a Durable Object client.
const globalForRoom = globalThis as unknown as { __rouletteRoom?: RoomState };

function room(): RoomState {
  if (globalForRoom.__rouletteRoom === undefined) {
    globalForRoom.__rouletteRoom = {
      current: null,
      history: [],
      loopHandle: null,
      initialising: null,
    };
  }
  return globalForRoom.__rouletteRoom;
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
    phase: 'betting',
    phaseStartedAt: Date.now(),
    serverSeed,
    serverSeedHash,
    nonce,
    winningSlot: slot,
    winningColor: color,
    rngRaw,
    bettors: new Map(),
  };
}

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
      // Settle: pay out winners, mark everyone settled, push to history.
      for (const bettor of cur.bettors.values()) {
        const winningStake = bettor.betsByColor[cur.winningColor];
        const mult = PAYOUT_MULTIPLIER[cur.winningColor];
        bettor.totalPayout = winningStake * BigInt(mult);
        bettor.settled = true;
        const net = bettor.totalPayout - bettor.totalBet;
        if (net > 0n) {
          pushLiveDrop({
            playerId: bettor.playerId,
            username: bettor.username,
            gameType: 'roulette',
            outcomeLabel: `${COLOR_LABEL[cur.winningColor]} ${mult}×`,
            multiplier: mult,
            netCC: net.toString(),
            payoutCC: bettor.totalPayout.toString(),
          });
        }
      }
      cur.phase = 'result';
      cur.phaseStartedAt = Date.now();
      r.history.unshift({
        roundId: cur.roundId,
        winningSlot: cur.winningSlot,
        winningColor: cur.winningColor,
        revealedServerSeed: cur.serverSeed,
        nonce: cur.nonce,
      });
      if (r.history.length > 60) r.history.length = 60;
    }
    return;
  }

  if (cur.phase === 'result') {
    if (elapsedMs >= RESULT_DURATION_MS) {
      void openBettingRound(cur.roundId + 1).then((next) => {
        r.current = next;
      });
    }
  }
}

export interface PlaceBetInput {
  playerId: string;
  username: string;
  color: RouletteColor;
  amountCC: bigint;
}

export interface PlaceBetResult {
  ok: true;
  roundId: number;
  bettors: number;
}

const MIN_BET = 10n;

export function placeBet(input: PlaceBetInput): PlaceBetResult {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  if (r.current.phase !== 'betting') {
    throw new Error('Bahis dönemi kapalı, sonraki rounda kadar bekle.');
  }
  if (input.amountCC < MIN_BET) throw new Error('En düşük bahis 10 CC.');
  if (input.color !== 'red' && input.color !== 'black' && input.color !== 'green') {
    throw new Error('Geçersiz renk.');
  }

  let bettor = r.current.bettors.get(input.playerId);
  if (bettor === undefined) {
    bettor = {
      playerId: input.playerId,
      username: input.username,
      betsByColor: { red: 0n, black: 0n, green: 0n },
      totalBet: 0n,
      totalPayout: 0n,
      settled: false,
    };
    r.current.bettors.set(input.playerId, bettor);
  }

  bettor.betsByColor[input.color] += input.amountCC;
  bettor.totalBet += input.amountCC;
  return { ok: true, roundId: r.current.roundId, bettors: r.current.bettors.size };
}

export interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: BettorSerialised[];
  /** Slot index 0..14. Only set when phase !== 'betting' (i.e. spinning or result). */
  winningSlot: number | null;
  /** Winning colour. Only set when phase !== 'betting'. */
  winningColor: RouletteColor | null;
  /** Revealed server seed for the most recently finished round. Only set in result phase. */
  revealedServerSeed: string | null;
  history: HistoryEntry[];
}

export function snapshot(): Snapshot {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  const revealing = cur.phase !== 'betting';
  return {
    roundId: cur.roundId,
    phase: cur.phase,
    phaseStartedAt: cur.phaseStartedAt,
    serverSeedHash: cur.serverSeedHash,
    nonce: cur.nonce,
    bettors: Array.from(cur.bettors.values()).map(serialiseBettor),
    winningSlot: revealing ? cur.winningSlot : null,
    winningColor: revealing ? cur.winningColor : null,
    revealedServerSeed: cur.phase === 'result' ? cur.serverSeed : null,
    history: r.history.slice(0, 60),
  };
}

function serialiseBettor(b: Bettor): BettorSerialised {
  return {
    playerId: b.playerId,
    username: b.username,
    betsByColor: {
      red: b.betsByColor.red.toString(),
      black: b.betsByColor.black.toString(),
      green: b.betsByColor.green.toString(),
    },
    totalBet: b.totalBet.toString(),
    totalPayout: b.totalPayout.toString(),
    settled: b.settled,
  };
}

/**
 * Phase durations exported so the client can compute countdowns without an
 * extra round trip. Keep these in sync with the timings used above.
 */
export const TIMINGS = {
  bettingMs: BETTING_DURATION_MS,
  spinningMs: SPINNING_DURATION_MS,
  resultMs: RESULT_DURATION_MS,
} as const;
