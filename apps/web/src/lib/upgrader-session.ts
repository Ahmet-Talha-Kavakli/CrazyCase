import 'server-only';
import { computeHMAC, createServerSeed, hashServerSeed } from '@crazycase/provably-fair';

/**
 * Server-side Upgrader session — single-player. One process = one Map.
 *
 * A *session* binds a (serverSeed, hash) tuple to a tab; sessions live across
 * multiple rounds with `nonce` incrementing on every `playRound`. We follow
 * the same shape as `case-opening-session.ts` — one secret seed per session,
 * rngRaw revealed per round; the serverSeed itself is revealed only when the
 * tab rotates (future endpoint) or the session is GC'd. For free-play V1 this
 * is sufficient: the player can verify a round end-to-end against the rngRaw
 * + probability shown, and the seed hash up-front commits the server to its
 * randomness.
 *
 * Production path: Cloudflare Durable Object keyed by user.
 *
 * NOTE: probability + roll math is intentionally inlined here to avoid adding
 * a workspace dependency on @crazycase/game-upgrader from the web app. The
 * canonical implementation lives in `packages/games/upgrader/src/mapper.ts`
 * with its own test coverage (those tests are the contract).
 */

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle

export const UPGRADER_HOUSE_EDGE = 0.85;
export const UPGRADER_MAX_PROBABILITY = 0.95;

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

export async function initSession(): Promise<{
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}> {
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
  });
  return { sessionId, serverSeedHash, nonce: 0 };
}

export function getSessionPublic(
  sessionId: string,
): { sessionId: string; serverSeedHash: string; nonce: number } | undefined {
  const s = SESSIONS.get(sessionId);
  if (!s) return undefined;
  return { sessionId: s.sessionId, serverSeedHash: s.serverSeedHash, nonce: s.nonce };
}

// ─── Math (mirrors packages/games/upgrader/src/mapper.ts) ────────────────────

function rollFromHex(hex: string): number {
  // Read first 4 bytes of digest as uniform [0, 1) — same as bytesToFloat(.., 0).
  const slice = hex.slice(0, 8);
  const bytes = parseInt(slice, 16);
  return bytes / 0x100000000;
}

function probability(
  sourceCC: bigint,
  targetCC: bigint,
  houseEdge: number,
  maxProb: number,
): number {
  if (sourceCC <= 0n || targetCC <= 0n) return 0;
  if (targetCC <= sourceCC) return 0;
  if (houseEdge <= 0 || houseEdge > 1) return 0;
  const fair = Number(sourceCC) / Number(targetCC);
  const withEdge = fair * houseEdge;
  if (!Number.isFinite(withEdge) || withEdge <= 0) return 0;
  return Math.min(withEdge, maxProb);
}

// ─── Round play ──────────────────────────────────────────────────────────────

export interface PlayInput {
  sessionId: string;
  sourceSkinId: string;
  sourcePriceCC: bigint;
  targetSkinId: string;
  targetPriceCC: bigint;
  clientSeed: string;
}

export interface PlayResult {
  roundId: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  rngRaw: string;
  rollValue: number;
  probability: number;
  multiplier: number;
  won: boolean;
  endedAt: number;
}

export async function playRound(input: PlayInput): Promise<PlayResult> {
  const session = SESSIONS.get(input.sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  if (input.sourcePriceCC <= 0n) throw new SessionError('Source skin price must be positive');
  if (input.targetPriceCC <= 0n) throw new SessionError('Target skin price must be positive');
  if (input.targetPriceCC <= input.sourcePriceCC) {
    throw new SessionError('Target skin must be more valuable than the source');
  }
  if (typeof input.sourceSkinId !== 'string' || input.sourceSkinId.length === 0) {
    throw new SessionError('sourceSkinId is required');
  }
  if (typeof input.targetSkinId !== 'string' || input.targetSkinId.length === 0) {
    throw new SessionError('targetSkinId is required');
  }
  if (typeof input.clientSeed !== 'string' || input.clientSeed.length === 0) {
    throw new SessionError('clientSeed is required');
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${session.sessionId}-${nonce}`;
  const rngRaw = await computeHMAC(session.serverSeed, input.clientSeed, nonce);
  const p = probability(
    input.sourcePriceCC,
    input.targetPriceCC,
    UPGRADER_HOUSE_EDGE,
    UPGRADER_MAX_PROBABILITY,
  );
  const roll = rollFromHex(rngRaw);
  const won = roll < p;
  const multiplier = Number(input.targetPriceCC) / Number(input.sourcePriceCC);

  return {
    roundId,
    nonce,
    serverSeedHash: session.serverSeedHash,
    clientSeed: input.clientSeed,
    rngRaw,
    rollValue: roll,
    probability: p,
    multiplier,
    won,
    endedAt: Date.now(),
  };
}

export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionError';
  }
}
