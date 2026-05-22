import 'server-only';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import {
  floorMultiplier,
  MINES_GRID_SIZE,
  MINES_MAX_MINES,
  MINES_MIN_MINES,
  minesLayout,
  minesMultiplier,
} from '@crazycase/game-mines';

/**
 * Server-side Mines session — single-player. One process = one Map.
 *
 * A *session* binds a (serverSeed, hash, nonce) tuple to a tab; sessions live
 * across multiple rounds, with `nonce` incrementing on every `startRound`.
 *
 * A *round* is a single bet. Lifecycle:
 *
 *   idle  →  startRound  →  running  →  cashout / bust  →  settled
 *
 * Mine positions are precomputed at `startRound` and held secret in the session
 * until the round settles. Per reveal we only confirm whether the chosen tile
 * IS a mine — the rest of the layout is never leaked early.
 *
 * Production path: Cloudflare Durable Object keyed by user. The session shape
 * here is intentionally that DO's serialised state.
 */

interface ActiveRound {
  roundId: string;
  sessionId: string;
  nonce: number;
  betCC: bigint;
  mineCount: number;
  mines: number[];
  revealed: number[];
  busted: boolean;
  cashedOut: boolean;
  settled: boolean;
  rngRaw: string;
  startedAt: number;
  endedAt: number | null;
}

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
  rounds: Map<string, ActiveRound>;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle
const MAX_ROUNDS_PER_SESSION = 50; // keep a recent window for PF verification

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
  if (!s) return undefined;
  return { sessionId: s.sessionId, serverSeedHash: s.serverSeedHash, nonce: s.nonce };
}

/** Start a new round. Server precomputes the mine layout (kept secret). */
export async function startRound(
  sessionId: string,
  betCC: bigint,
  mineCount: number,
): Promise<{ roundId: string; mineCount: number; nonce: number; serverSeedHash: string }> {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  if (!Number.isInteger(mineCount) || mineCount < MINES_MIN_MINES || mineCount > MINES_MAX_MINES) {
    throw new SessionError(`mineCount must be an integer in [${MINES_MIN_MINES}, ${MINES_MAX_MINES}]`);
  }
  if (betCC <= 0n) {
    throw new SessionError('Bet must be a positive amount');
  }

  // Block opening a second round while an old one is running (single-player).
  for (const round of session.rounds.values()) {
    if (!round.settled) {
      throw new SessionError('A round is already in progress — finish or cash out first');
    }
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${sessionId}-${nonce}`;
  const clientSeed = `mines-round-${nonce}`;
  const rngRaw = await computeHMAC(session.serverSeed, clientSeed, nonce);
  const mines = minesLayout(rngRaw, mineCount);

  const round: ActiveRound = {
    roundId,
    sessionId,
    nonce,
    betCC,
    mineCount,
    mines,
    revealed: [],
    busted: false,
    cashedOut: false,
    settled: false,
    rngRaw,
    startedAt: Date.now(),
    endedAt: null,
  };
  session.rounds.set(roundId, round);

  // Trim history (keep most recent N).
  if (session.rounds.size > MAX_ROUNDS_PER_SESSION) {
    const oldest = [...session.rounds.values()]
      .filter((r) => r.settled)
      .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0));
    if (oldest.length > 0) {
      session.rounds.delete(oldest[0]!.roundId);
    }
  }

  return {
    roundId,
    mineCount,
    nonce,
    serverSeedHash: session.serverSeedHash,
  };
}

export interface RevealResult {
  roundId: string;
  tileIndex: number;
  revealed: number[];
  isMine: boolean;
  busted: boolean;
  safeCount: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  /** Revealed only on bust — the full mine layout for animation + verification. */
  mines: number[] | null;
  /** PF reveal payload — only present on settle (bust). */
  clientSeed: string | null;
  revealedServerSeed: string | null;
  rngRaw: string | null;
}

export function revealTile(sessionId: string, roundId: string, tileIndex: number): RevealResult {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  const round = session.rounds.get(roundId);
  if (!round) throw new SessionError('Round not found');
  if (round.settled) throw new SessionError('Round already settled');
  if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= MINES_GRID_SIZE) {
    throw new SessionError('tileIndex out of range');
  }
  if (round.revealed.includes(tileIndex)) {
    throw new SessionError('Tile already revealed');
  }
  if (round.revealed.length >= MINES_GRID_SIZE - round.mineCount) {
    throw new SessionError('All safe tiles already revealed — cash out');
  }

  round.revealed.push(tileIndex);
  const isMine = round.mines.includes(tileIndex);
  if (isMine) {
    round.busted = true;
    round.settled = true;
    round.endedAt = Date.now();
  }

  const safeCount = round.busted ? round.revealed.length - 1 : round.revealed.length;
  const currentMultiplier = floorMultiplier(minesMultiplier(safeCount, round.mineCount));
  const safeTilesRemaining = MINES_GRID_SIZE - round.mineCount - safeCount;
  const nextMultiplier =
    !round.busted && safeTilesRemaining > 0
      ? floorMultiplier(minesMultiplier(safeCount + 1, round.mineCount))
      : null;
  const maxMultiplier = floorMultiplier(
    minesMultiplier(MINES_GRID_SIZE - round.mineCount, round.mineCount),
  );

  return {
    roundId: round.roundId,
    tileIndex,
    revealed: [...round.revealed],
    isMine,
    busted: round.busted,
    safeCount,
    currentMultiplier,
    nextMultiplier,
    maxMultiplier,
    mines: round.busted ? [...round.mines] : null,
    clientSeed: round.busted ? `mines-round-${round.nonce}` : null,
    revealedServerSeed: round.busted ? session.serverSeed : null,
    rngRaw: round.busted ? round.rngRaw : null,
  };
}

export interface CashoutResult {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  safeCount: number;
  mines: number[];
  revealed: number[];
  clientSeed: string;
  revealedServerSeed: string;
  serverSeedHash: string;
  nonce: number;
  rngRaw: string;
}

export function cashout(sessionId: string, roundId: string): CashoutResult {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  const round = session.rounds.get(roundId);
  if (!round) throw new SessionError('Round not found');
  if (round.settled) throw new SessionError('Round already settled');
  if (round.revealed.length === 0) {
    throw new SessionError('Reveal at least one tile before cashing out');
  }

  const safeCount = round.revealed.length;
  const multiplier = floorMultiplier(minesMultiplier(safeCount, round.mineCount));
  const payoutCC = (round.betCC * BigInt(Math.round(multiplier * 100))) / 100n;

  round.cashedOut = true;
  round.settled = true;
  round.endedAt = Date.now();

  return {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    payoutCC: payoutCC.toString(),
    multiplier,
    safeCount,
    mines: [...round.mines],
    revealed: [...round.revealed],
    clientSeed: `mines-round-${round.nonce}`,
    revealedServerSeed: session.serverSeed,
    serverSeedHash: session.serverSeedHash,
    nonce: round.nonce,
    rngRaw: round.rngRaw,
  };
}

/**
 * Caller-friendly error class — the API routes translate this into 4xx JSON.
 */
export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionError';
  }
}
