import 'server-only';
import { CrashEngine, multiplierAt } from '@crazycase/game-crash';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import { crashMultiplier } from '@crazycase/game-crash';

/**
 * Crash server-side session store. Same shape as case-opening's manager but with
 * per-round state (crashPoint locked in at round start, settlement on cashout).
 *
 * Production path: this whole module is a drop-in replacement for a Cloudflare
 * Durable Object. The DO would persist sessions across worker restarts and host
 * the tick loop for multi-player Crash; the round-state machine is identical.
 */

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
}

interface ActiveRound {
  roundId: string;
  sessionId: string;
  nonce: number;
  startedAt: number;        // ms wall clock
  betCC: bigint;
  autoCashout: number | undefined;
  crashPoint: number;       // pre-computed at round start
  rngRaw: string;           // HMAC output for audit
  settled: boolean;
  busted: boolean;
  cashoutMultiplier: number | null;
  payoutCC: bigint;
}

const SESSIONS = new Map<string, Session>();
const ROUNDS = new Map<string, ActiveRound>();
const SESSION_TTL_MS = 60 * 60 * 1000;
const ROUND_TTL_MS = 10 * 60 * 1000;

const engine = new CrashEngine();

function uuid(): string {
  return crypto.randomUUID();
}

function gcSessions(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of SESSIONS) if (s.createdAt < cutoff) SESSIONS.delete(id);
}

function gcRounds(): void {
  const cutoff = Date.now() - ROUND_TTL_MS;
  for (const [id, r] of ROUNDS) if (r.startedAt < cutoff) ROUNDS.delete(id);
}

export async function initSession(): Promise<{ sessionId: string; serverSeedHash: string }> {
  gcSessions();
  gcRounds();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const sessionId = uuid();
  SESSIONS.set(sessionId, { sessionId, serverSeed, serverSeedHash, nonce: 0, createdAt: Date.now() });
  return { sessionId, serverSeedHash };
}

export function getSession(sessionId: string): Session | undefined {
  return SESSIONS.get(sessionId);
}

export interface StartRoundInput {
  sessionId: string;
  betCC: bigint;
  autoCashout?: number;
}

export interface StartRoundResult {
  roundId: string;
  startedAt: number;
  nonce: number;
  serverSeedHash: string;
}

export async function startRound(input: StartRoundInput): Promise<StartRoundResult> {
  const session = SESSIONS.get(input.sessionId);
  if (!session) throw new Error('Session not found or expired');

  const validation = engine.validateBet(
    { id: 'free-play', username: 'Player' },
    input.betCC,
    { betCC: input.betCC, autoCashout: input.autoCashout },
  );
  if (!validation.valid) throw new Error(`Invalid bet: ${validation.reason}`);

  session.nonce += 1;
  const nonce = session.nonce;
  const rngRaw = await computeHMAC(session.serverSeed, session.sessionId, nonce);
  const crashPoint = crashMultiplier(rngRaw);
  const roundId = `${session.sessionId}-${nonce}`;

  const round: ActiveRound = {
    roundId,
    sessionId: session.sessionId,
    nonce,
    startedAt: Date.now(),
    betCC: input.betCC,
    autoCashout: input.autoCashout,
    crashPoint,
    rngRaw,
    settled: false,
    busted: false,
    cashoutMultiplier: null,
    payoutCC: 0n,
  };
  ROUNDS.set(roundId, round);

  return {
    roundId,
    startedAt: round.startedAt,
    nonce,
    serverSeedHash: session.serverSeedHash,
  };
}

export interface CashoutResult {
  roundId: string;
  settled: true;
  busted: boolean;
  cashoutMultiplier: number | null;
  payoutCC: string;
  crashPoint: number;
  rngRaw: string;
}

export function cashoutRound(sessionId: string, roundId: string): CashoutResult {
  const round = ROUNDS.get(roundId);
  if (!round) throw new Error('Round not found');
  if (round.sessionId !== sessionId) throw new Error('Round does not belong to session');
  if (round.settled) {
    return serializeCashout(round);
  }

  const now = Date.now();
  const elapsedSec = (now - round.startedAt) / 1000;
  const currentMultiplier = multiplierAt(elapsedSec);

  if (currentMultiplier >= round.crashPoint) {
    round.busted = true;
    round.cashoutMultiplier = null;
    round.payoutCC = 0n;
  } else {
    round.busted = false;
    round.cashoutMultiplier = currentMultiplier;
    round.payoutCC = (round.betCC * BigInt(Math.round(currentMultiplier * 100))) / 100n;
  }
  round.settled = true;
  return serializeCashout(round);
}

/**
 * Force-settle a round whose visible multiplier passed the crash point without
 * any cashout. Idempotent — a round already settled stays the same. Reveals the
 * crashPoint and rngRaw for client-side verification.
 */
export function finalizeRound(sessionId: string, roundId: string): CashoutResult {
  const round = ROUNDS.get(roundId);
  if (!round) throw new Error('Round not found');
  if (round.sessionId !== sessionId) throw new Error('Round does not belong to session');

  if (!round.settled) {
    // Check auto-cashout: if it would have settled before the crash, honour it.
    if (
      round.autoCashout !== undefined &&
      round.autoCashout >= 1.01 &&
      round.autoCashout <= round.crashPoint
    ) {
      round.cashoutMultiplier = round.autoCashout;
      round.busted = false;
      round.payoutCC = (round.betCC * BigInt(Math.round(round.autoCashout * 100))) / 100n;
    } else {
      round.busted = true;
      round.cashoutMultiplier = null;
      round.payoutCC = 0n;
    }
    round.settled = true;
  }
  return serializeCashout(round);
}

export interface RevealResult {
  sessionId: string;
  revealedServerSeed: string;
  newSessionId: string;
  newServerSeedHash: string;
}

export async function rotateSession(sessionId: string): Promise<RevealResult> {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new Error('Session not found or expired');

  const revealed = session.serverSeed;
  SESSIONS.delete(sessionId);

  const next = await initSession();
  return {
    sessionId,
    revealedServerSeed: revealed,
    newSessionId: next.sessionId,
    newServerSeedHash: next.serverSeedHash,
  };
}

function serializeCashout(round: ActiveRound): CashoutResult {
  return {
    roundId: round.roundId,
    settled: true,
    busted: round.busted,
    cashoutMultiplier: round.cashoutMultiplier,
    payoutCC: round.payoutCC.toString(),
    crashPoint: round.crashPoint,
    rngRaw: round.rngRaw,
  };
}
