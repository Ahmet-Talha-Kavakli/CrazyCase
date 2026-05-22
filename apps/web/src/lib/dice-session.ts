import 'server-only';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import {
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  diceIsWin,
  diceMultiplier,
  diceProbability,
  diceRoll,
  floorMultiplier,
  roundTarget,
  type DiceDirection,
} from '@crazycase/game-dice';

/**
 * Server-side Dice (Hi-Lo) session — single-player. One process = one Map.
 *
 * Unlike Mines (which has in-flight reveals), Dice is one-shot per round: the
 * client posts (bet, target, direction) and the server computes and returns
 * the entire outcome plus the PF reveal in one trip. We still maintain a
 * *session* so each tab has a stable (serverSeed, hash) for the duration of a
 * play streak — the nonce increments per roll and is bound to the hash.
 *
 * Production path: Cloudflare Durable Object keyed by user. The session shape
 * here is intentionally that DO's serialised state.
 */

interface SettledRound {
  roundId: string;
  sessionId: string;
  nonce: number;
  betCC: bigint;
  target: number;
  direction: DiceDirection;
  roll: number;
  won: boolean;
  multiplier: number;
  probability: number;
  payoutCC: bigint;
  rngRaw: string;
  endedAt: number;
}

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
  rounds: Map<string, SettledRound>;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour idle
const MAX_ROUNDS_PER_SESSION = 100; // keep a recent window for PF verification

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

export interface RollResult {
  roundId: string;
  nonce: number;
  betCC: string;
  target: number;
  direction: DiceDirection;
  roll: number;
  won: boolean;
  multiplier: number;
  probability: number;
  payoutCC: string;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  rngRaw: string;
}

/**
 * Roll a single dice round. Stateless from the client's perspective: bet, pick,
 * receive outcome + PF reveal.
 *
 * The session's server seed is *not* rotated between rolls inside a session —
 * the nonce alone provides per-round entropy, matching Stake's "seed pair +
 * nonce" model. Players who want a fresh seed can `initSession` again.
 */
export async function rollRound(
  sessionId: string,
  betCC: bigint,
  target: number,
  direction: DiceDirection,
): Promise<RollResult> {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  if (betCC <= 0n) {
    throw new SessionError('Bet must be a positive amount');
  }
  if (direction !== 'under' && direction !== 'over') {
    throw new SessionError('direction must be "under" or "over"');
  }
  if (typeof target !== 'number' || !Number.isFinite(target)) {
    throw new SessionError('target must be a finite number');
  }
  const snappedTarget = roundTarget(target);
  if (snappedTarget < DICE_MIN_TARGET || snappedTarget > DICE_MAX_TARGET) {
    throw new SessionError(`target must be in [${DICE_MIN_TARGET}, ${DICE_MAX_TARGET}]`);
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${sessionId}-${nonce}`;
  const clientSeed = `dice-round-${nonce}`;
  const rngRaw = await computeHMAC(session.serverSeed, clientSeed, nonce);
  const roll = diceRoll(rngRaw);
  const won = diceIsWin(roll, snappedTarget, direction);
  const multiplier = floorMultiplier(diceMultiplier(snappedTarget, direction));
  const probability = diceProbability(snappedTarget, direction);
  const payoutCC = won ? (betCC * BigInt(Math.round(multiplier * 100))) / 100n : 0n;

  const round: SettledRound = {
    roundId,
    sessionId,
    nonce,
    betCC,
    target: snappedTarget,
    direction,
    roll,
    won,
    multiplier,
    probability,
    payoutCC,
    rngRaw,
    endedAt: Date.now(),
  };
  session.rounds.set(roundId, round);

  // Trim history (keep the most recent N).
  if (session.rounds.size > MAX_ROUNDS_PER_SESSION) {
    const oldest = [...session.rounds.values()].sort((a, b) => a.endedAt - b.endedAt);
    if (oldest.length > 0) {
      session.rounds.delete(oldest[0]!.roundId);
    }
  }

  return {
    roundId,
    nonce,
    betCC: betCC.toString(),
    target: snappedTarget,
    direction,
    roll,
    won,
    multiplier,
    probability,
    payoutCC: payoutCC.toString(),
    serverSeedHash: session.serverSeedHash,
    revealedServerSeed: session.serverSeed,
    clientSeed,
    rngRaw,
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
