import 'server-only';
import { createServerSeed, hashServerSeed } from '@crazycase/provably-fair';
import { SlotEngine, type SlotResult } from '@crazycase/game-slot';

/**
 * Server-side Slot session — single-player. One process = one Map. Mirrors
 * the Plinko / Mines session structure for consistency across games.
 *
 * Slot spins are *fire-and-forget*: server computes the full SlotResult at
 * play time (grid + wins + totalMultiplier + payoutCC) and returns it
 * immediately along with the revealed PF material. The client animates the
 * reels and applies win flashes from the computed grid; no intermediate
 * "reveal" requests.
 *
 * Sessions hold (serverSeed, hash, nonce). Each `playSpin` increments nonce.
 *
 * Production path: Cloudflare Durable Object keyed by user. The shape here is
 * intentionally what that DO would persist.
 */

interface SettledSpin {
  roundId: string;
  sessionId: string;
  nonce: number;
  betCC: bigint;
  grid: SlotResult['grid'];
  wins: SlotResult['wins'];
  totalMultiplier: number;
  payoutCC: bigint;
  rngRaw: string;
  startedAt: number;
  endedAt: number;
}

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
  rounds: Map<string, SettledSpin>;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle
const MAX_ROUNDS_PER_SESSION = 50;
const MIN_BET_CC = 10n;
const MAX_BET_CC = 10_000_000n;

function uuid(): string {
  return crypto.randomUUID();
}

function touch(session: Session): void {
  session.lastTouchedAt = Date.now();
}

function gc(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of SESSIONS) {
    if (s.lastTouchedAt < cutoff) SESSIONS.delete(id);
  }
}

export async function initSession(): Promise<{ sessionId: string; serverSeedHash: string }> {
  gc();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const sessionId = uuid();
  const now = Date.now();
  SESSIONS.set(sessionId, {
    sessionId,
    serverSeed,
    serverSeedHash,
    nonce: 0,
    createdAt: now,
    lastTouchedAt: now,
    rounds: new Map(),
  });
  return { sessionId, serverSeedHash };
}

export function getSessionPublic(
  sessionId: string,
): { sessionId: string; serverSeedHash: string; nonce: number } | undefined {
  const s = SESSIONS.get(sessionId);
  if (s === undefined) return undefined;
  return { sessionId: s.sessionId, serverSeedHash: s.serverSeedHash, nonce: s.nonce };
}

export interface PlaySpinResult {
  roundId: string;
  sessionId: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  /** Revealed immediately — Slot spin is settled atomically. */
  revealedServerSeed: string;
  rngRaw: string;
  betCC: string;
  payoutCC: string;
  grid: SlotResult['grid'];
  wins: SlotResult['wins'];
  totalMultiplier: number;
}

export async function playSpin(
  sessionId: string,
  betCC: bigint,
): Promise<PlaySpinResult> {
  const session = SESSIONS.get(sessionId);
  if (session === undefined) throw new SessionError('Session not found or expired');
  touch(session);

  if (typeof betCC !== 'bigint' || betCC <= 0n) {
    throw new SessionError('Bet must be a positive amount');
  }
  if (betCC < MIN_BET_CC) {
    throw new SessionError(`Minimum bet is ${MIN_BET_CC} CC`);
  }
  if (betCC > MAX_BET_CC) {
    throw new SessionError(`Maximum bet is ${MAX_BET_CC} CC`);
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${sessionId}-${nonce}`;
  const clientSeed = `slot-round-${nonce}`;
  const startedAt = Date.now();

  const { result, rngRaw } = await SlotEngine.resolve(
    session.serverSeed,
    clientSeed,
    nonce,
    betCC,
  );

  const settled: SettledSpin = {
    roundId,
    sessionId,
    nonce,
    betCC,
    grid: result.grid,
    wins: result.wins,
    totalMultiplier: result.totalMultiplier,
    payoutCC: result.payoutCC,
    rngRaw,
    startedAt,
    endedAt: Date.now(),
  };
  session.rounds.set(roundId, settled);

  if (session.rounds.size > MAX_ROUNDS_PER_SESSION) {
    const oldest = [...session.rounds.values()].sort((a, b) => a.endedAt - b.endedAt);
    const head = oldest[0];
    if (head !== undefined) session.rounds.delete(head.roundId);
  }

  return {
    roundId,
    sessionId,
    nonce,
    serverSeedHash: session.serverSeedHash,
    clientSeed,
    revealedServerSeed: session.serverSeed,
    rngRaw,
    betCC: betCC.toString(),
    payoutCC: result.payoutCC.toString(),
    grid: result.grid,
    wins: result.wins,
    totalMultiplier: result.totalMultiplier,
  };
}

/** Caller-friendly error class — API routes translate this into 4xx JSON. */
export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionError';
  }
}
