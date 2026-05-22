import 'server-only';
import { multiplierAt, crashPlusPoint } from '@crazycase/game-crash-plus';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { pushLiveDrop } from './live-drops';

/**
 * Continuous Crash+ (Rush) room — server-side singleton game loop.
 *
 * Crash+ is the insane.gg-branded high-variance variant of Crash with a
 * recognisable twist: ~2% of rounds RUSH (instant crash at 1.00×). All other
 * mechanics mirror Crash exactly so players can transfer skills between modes.
 *
 * Production path: this module's responsibilities (phase clock, bet
 * acceptance, cashout settlement, history) move into a Cloudflare Durable
 * Object so state survives across processes and the WebSocket fan-out scales.
 * The public API (placeBet / cashout / snapshot) stays identical so the UI
 * does not change.
 *
 * Phase loop:
 *   betting  (BETTING_DURATION_MS, ~7s)  → users may place bets
 *   running  (until crashPoint reached)  → multiplier visible, users may cash out
 *   crashed  (CRASHED_PAUSE_MS, ~4s)     → reveal + history update
 *   → next round
 */

const TICK_INTERVAL_MS = 100;
const BETTING_DURATION_MS = 7_000;
const CRASHED_PAUSE_MS = 4_000;
const SAFETY_HORIZON_SEC = 90;

export type Phase = 'betting' | 'running' | 'crashed';

export interface Bettor {
  playerId: string;
  username: string;
  betCC: bigint;
  autoCashout: number | undefined;
  cashedOutAt: number | null;
  payoutCC: bigint;
}

export interface BettorSerialised {
  playerId: string;
  username: string;
  betCC: string;
  autoCashout: number | null;
  cashedOutAt: number | null;
  payoutCC: string;
}

export interface HistoryEntry {
  roundId: number;
  crashPoint: number;
  rushed: boolean;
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
  crashPoint: number;
  rushed: boolean;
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
// in production we replace this entire module with a Durable Object client.
const globalForRoom = globalThis as unknown as { __crashPlusRoom?: RoomState };

function room(): RoomState {
  if (globalForRoom.__crashPlusRoom === undefined) {
    globalForRoom.__crashPlusRoom = { current: null, history: [], loopHandle: null, initialising: null };
  }
  return globalForRoom.__crashPlusRoom;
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
  const { crashPoint, rushed } = crashPlusPoint(rngRaw);

  return {
    roundId,
    phase: 'betting',
    phaseStartedAt: Date.now(),
    serverSeed,
    serverSeedHash,
    nonce,
    crashPoint,
    rushed,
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
      cur.phase = 'running';
      cur.phaseStartedAt = Date.now();
    }
    return;
  }

  if (cur.phase === 'running') {
    const elapsedSec = elapsedMs / 1000;
    const currentMult = multiplierAt(elapsedSec);

    // Auto-cashout enforcement: bettors who set an auto target at or under the
    // current multiplier (and strictly below crash) get settled immediately.
    // Rushed rounds (crashPoint === 1.00) skip this entirely because no auto
    // target can be < 1.00.
    for (const bettor of cur.bettors.values()) {
      if (bettor.cashedOutAt !== null) continue;
      if (
        bettor.autoCashout !== undefined &&
        bettor.autoCashout <= currentMult &&
        bettor.autoCashout < cur.crashPoint
      ) {
        bettor.cashedOutAt = bettor.autoCashout;
        bettor.payoutCC = (bettor.betCC * BigInt(Math.round(bettor.autoCashout * 100))) / 100n;
      }
    }

    if (currentMult >= cur.crashPoint || elapsedSec > SAFETY_HORIZON_SEC) {
      // Bust: any bettor not yet cashed out loses.
      cur.phase = 'crashed';
      cur.phaseStartedAt = Date.now();
      r.history.unshift({
        roundId: cur.roundId,
        crashPoint: cur.crashPoint,
        rushed: cur.rushed,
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
          playerId: bettor.playerId,
          username: bettor.username,
          gameType: 'crash-plus',
          outcomeLabel: `${bettor.cashedOutAt.toFixed(2)}×`,
          multiplier: bettor.cashedOutAt,
          netCC: net.toString(),
          payoutCC: bettor.payoutCC.toString(),
        });
      }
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

export interface PlaceBetInput {
  playerId: string;
  username: string;
  betCC: bigint;
  autoCashout?: number;
}

export interface PlaceBetResult {
  ok: true;
  roundId: number;
  bettors: number;
}

export function placeBet(input: PlaceBetInput): PlaceBetResult {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  if (r.current.phase !== 'betting') throw new Error('Bahis dönemi kapalı, sonraki rounda kadar bekle.');
  if (r.current.bettors.has(input.playerId)) throw new Error('Bu round için zaten bahis yerleştirdin.');
  if (input.betCC < 10n) throw new Error('En düşük bahis 10 CC.');
  if (input.autoCashout !== undefined && (input.autoCashout < 1.01 || input.autoCashout > 1000)) {
    throw new Error('Otomatik çekiş 1.01 ile 1000× arasında olmalı.');
  }

  r.current.bettors.set(input.playerId, {
    playerId: input.playerId,
    username: input.username,
    betCC: input.betCC,
    autoCashout: input.autoCashout,
    cashedOutAt: null,
    payoutCC: 0n,
  });
  return { ok: true, roundId: r.current.roundId, bettors: r.current.bettors.size };
}

export interface CashoutResult {
  ok: true;
  roundId: number;
  multiplier: number;
  payoutCC: string;
  busted: boolean;
}

export function cashoutPlayer(playerId: string): CashoutResult {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  if (r.current.phase !== 'running') throw new Error('Round çalışmıyor.');

  const bettor = r.current.bettors.get(playerId);
  if (!bettor) throw new Error('Bu round için bahsin yok.');
  if (bettor.cashedOutAt !== null) {
    return {
      ok: true,
      roundId: r.current.roundId,
      multiplier: bettor.cashedOutAt,
      payoutCC: bettor.payoutCC.toString(),
      busted: false,
    };
  }

  const elapsedSec = (Date.now() - r.current.phaseStartedAt) / 1000;
  const currentMult = multiplierAt(elapsedSec);

  if (currentMult >= r.current.crashPoint) {
    // Already crashed before this request landed. Rushed rounds bust at 1.00×
    // the instant they start running, so this branch is what catches "I tried
    // to cash out a Rush round" attempts.
    return {
      ok: true,
      roundId: r.current.roundId,
      multiplier: r.current.crashPoint,
      payoutCC: '0',
      busted: true,
    };
  }

  bettor.cashedOutAt = currentMult;
  bettor.payoutCC = (bettor.betCC * BigInt(Math.round(currentMult * 100))) / 100n;
  return {
    ok: true,
    roundId: r.current.roundId,
    multiplier: currentMult,
    payoutCC: bettor.payoutCC.toString(),
    busted: false,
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
  /**
   * True iff the round just crashed and it was a Rush (instant 1.00×). UI
   * shows a big "RUSHED — 1.00×" stamp during the crashed phase when this is
   * true. Null/false in other phases.
   */
  rushed: boolean;
  /** Revealed server seed for the most recently crashed round. */
  revealedServerSeed: string | null;
  history: { roundId: number; crashPoint: number; rushed: boolean }[];
}

export function snapshot(): Snapshot {
  const r = room();
  if (r.current === null) throw new Error('Room not initialised');
  const cur = r.current;
  return {
    roundId: cur.roundId,
    phase: cur.phase,
    phaseStartedAt: cur.phaseStartedAt,
    serverSeedHash: cur.serverSeedHash,
    nonce: cur.nonce,
    bettors: Array.from(cur.bettors.values()).map(serialiseBettor),
    crashPoint: cur.phase === 'crashed' ? cur.crashPoint : null,
    rushed: cur.phase === 'crashed' ? cur.rushed : false,
    revealedServerSeed: cur.phase === 'crashed' ? cur.serverSeed : null,
    history: r.history.slice(0, 60).map((h) => ({
      roundId: h.roundId,
      crashPoint: h.crashPoint,
      rushed: h.rushed,
    })),
  };
}

function serialiseBettor(b: Bettor): BettorSerialised {
  return {
    playerId: b.playerId,
    username: b.username,
    betCC: b.betCC.toString(),
    autoCashout: b.autoCashout ?? null,
    cashedOutAt: b.cashedOutAt,
    payoutCC: b.payoutCC.toString(),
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
