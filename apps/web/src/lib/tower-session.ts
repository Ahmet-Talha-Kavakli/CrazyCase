import 'server-only';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import {
  floorMultiplier,
  getTowerConfig,
  isTowerDifficulty,
  towerLayout,
  towerMaxMultiplier,
  towerMultiplier,
  type TowerDifficulty,
} from '@crazycase/game-tower';

/**
 * Server-side Tower session — single-player. One process = one Map.
 *
 * A *session* binds a (serverSeed, hash, nonce) tuple to a tab; sessions live
 * across multiple rounds, with `nonce` incrementing on every `startRound`.
 *
 * A *round* is a single bet. Lifecycle:
 *
 *   idle  →  startRound  →  running  →  cashout / bust / top-out  →  settled
 *
 * The per-row mine layout is precomputed at `startRound` and held secret in
 * the session until the round settles. Per reveal we only confirm whether the
 * chosen tile IS a mine — the rest of the layout is never leaked early.
 *
 * Mirrors the shape of `mines-session.ts` so the eventual Durable Object
 * migration can reuse the same serialised state.
 */

interface ActiveRound {
  roundId: string;
  sessionId: string;
  nonce: number;
  betCC: bigint;
  difficulty: TowerDifficulty;
  layout: number[][];
  /** Column picks the player committed to, one per row from the bottom up. */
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
const MAX_ROUNDS_PER_SESSION = 50;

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

/** Start a new round. Server precomputes the per-row mine layout (kept secret). */
export async function startRound(
  sessionId: string,
  betCC: bigint,
  difficulty: TowerDifficulty,
): Promise<{
  roundId: string;
  difficulty: TowerDifficulty;
  rows: number;
  cols: number;
  minesPerRow: number;
  nonce: number;
  serverSeedHash: string;
}> {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  if (!isTowerDifficulty(difficulty)) {
    throw new SessionError('Invalid difficulty');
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
  const clientSeed = `tower-round-${nonce}`;
  const rngRaw = await computeHMAC(session.serverSeed, clientSeed, nonce);
  const layout = towerLayout(rngRaw, difficulty);
  const cfg = getTowerConfig(difficulty);

  const round: ActiveRound = {
    roundId,
    sessionId,
    nonce,
    betCC,
    difficulty,
    layout,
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
    difficulty,
    rows: cfg.rows,
    cols: cfg.cols,
    minesPerRow: cfg.minesPerRow,
    nonce,
    serverSeedHash: session.serverSeedHash,
  };
}

export interface TowerRevealResult {
  roundId: string;
  rowIndex: number;
  columnIndex: number;
  revealed: number[];
  isMine: boolean;
  busted: boolean;
  /** Number of safe rows cleared so far (current level). */
  level: number;
  currentMultiplier: number;
  /** Multiplier the next safe step would lock in; null if topped out or busted. */
  nextMultiplier: number | null;
  maxMultiplier: number;
  /** True if the player just topped out (cleared every row). Auto-settles. */
  toppedOut: boolean;
  /** When busted or topped-out: per-row mine columns revealed for animation. */
  layout: number[][] | null;
  /** PF payload revealed only on settle (bust or top-out). */
  clientSeed: string | null;
  revealedServerSeed: string | null;
  rngRaw: string | null;
  /** When topped-out: the payout from the auto-settle. */
  payoutCC: string | null;
}

/**
 * Reveal a tile. The player must pick the next row (their current level); any
 * other row index is rejected. This keeps the climb monotonic and matches the
 * "one pick per row, bottom-up" rule.
 */
export function revealTile(
  sessionId: string,
  roundId: string,
  rowIndex: number,
  columnIndex: number,
): TowerRevealResult {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  const round = session.rounds.get(roundId);
  if (!round) throw new SessionError('Round not found');
  if (round.settled) throw new SessionError('Round already settled');

  const cfg = getTowerConfig(round.difficulty);
  const expectedRow = round.revealed.length;
  if (rowIndex !== expectedRow) {
    throw new SessionError(`Must pick row ${expectedRow} next (got ${rowIndex})`);
  }
  if (!Number.isInteger(columnIndex) || columnIndex < 0 || columnIndex >= cfg.cols) {
    throw new SessionError('columnIndex out of range');
  }

  round.revealed.push(columnIndex);
  const rowMines = round.layout[rowIndex] ?? [];
  const isMine = rowMines.includes(columnIndex);

  if (isMine) {
    round.busted = true;
    round.settled = true;
    round.endedAt = Date.now();
  }

  const level = round.busted ? round.revealed.length - 1 : round.revealed.length;
  const toppedOut = !round.busted && level === cfg.rows;
  if (toppedOut) {
    round.cashedOut = true;
    round.settled = true;
    round.endedAt = Date.now();
  }

  const currentMultiplier = floorMultiplier(towerMultiplier(level, round.difficulty));
  const nextMultiplier =
    !round.busted && !toppedOut
      ? floorMultiplier(towerMultiplier(level + 1, round.difficulty))
      : null;
  const maxMultiplier = floorMultiplier(towerMaxMultiplier(round.difficulty));

  const settled = round.settled;
  const payoutCC =
    toppedOut && !round.busted
      ? (round.betCC * BigInt(Math.round(currentMultiplier * 100))) / 100n
      : null;

  return {
    roundId: round.roundId,
    rowIndex,
    columnIndex,
    revealed: [...round.revealed],
    isMine,
    busted: round.busted,
    level,
    currentMultiplier,
    nextMultiplier,
    maxMultiplier,
    toppedOut,
    layout: settled ? round.layout.map((r) => [...r]) : null,
    clientSeed: settled ? `tower-round-${round.nonce}` : null,
    revealedServerSeed: settled ? session.serverSeed : null,
    rngRaw: settled ? round.rngRaw : null,
    payoutCC: payoutCC !== null ? payoutCC.toString() : null,
  };
}

export interface TowerCashoutResult {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  level: number;
  difficulty: TowerDifficulty;
  layout: number[][];
  revealed: number[];
  clientSeed: string;
  revealedServerSeed: string;
  serverSeedHash: string;
  nonce: number;
  rngRaw: string;
}

export function cashout(sessionId: string, roundId: string): TowerCashoutResult {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  const round = session.rounds.get(roundId);
  if (!round) throw new SessionError('Round not found');
  if (round.settled) throw new SessionError('Round already settled');
  if (round.revealed.length === 0) {
    throw new SessionError('Clear at least one row before cashing out');
  }

  const level = round.revealed.length;
  const multiplier = floorMultiplier(towerMultiplier(level, round.difficulty));
  const payoutCC = (round.betCC * BigInt(Math.round(multiplier * 100))) / 100n;

  round.cashedOut = true;
  round.settled = true;
  round.endedAt = Date.now();

  return {
    roundId: round.roundId,
    betCC: round.betCC.toString(),
    payoutCC: payoutCC.toString(),
    multiplier,
    level,
    difficulty: round.difficulty,
    layout: round.layout.map((r) => [...r]),
    revealed: [...round.revealed],
    clientSeed: `tower-round-${round.nonce}`,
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
