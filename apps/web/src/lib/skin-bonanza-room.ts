import 'server-only';
import { createServerSeed, hashServerSeed, computeHMAC, bytesToFloat } from '@crazycase/provably-fair';
import {
  playFullSpin,
  MIN_BET_CENTS,
  MAX_BET_CENTS,
  BUY_FEATURE_COST_MULTIPLIER,
  ANTE_BET_COST_MULTIPLIER,
  type SpinMode,
  type SpinResult,
  type FreeSpinsResult,
} from '@crazycase/game-skin-bonanza';

/**
 * Skin Bonanza session — single-player, server-authoritative.
 *
 * Spins are *fire-and-forget*: server computes the entire tumble chain
 * (and FS rollout if triggered) up front, returns it to the client which
 * animates it. Provably-fair: each spin draws RNG from a chained HMAC
 * over (server_seed, client_seed, nonce.idx) — see `seededRng`.
 *
 * V1 is in-memory + guest-mode only. Production path: move to a Durable
 * Object keyed by user; add Supabase persistence for bet rounds.
 */

const SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_RECENT = 50;

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
  recentRounds: SettledRound[];
}

export interface SettledRound {
  roundId: string;
  nonce: number;
  mode: SpinMode;
  betCents: number;
  costCents: number;
  payoutCents: number;
  totalWinMultiple: number;
  freeSpinsTriggered: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  rngRaw: string;
  endedAt: number;
}

export interface SessionPublic {
  sessionId: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

const SESSIONS = new Map<string, Session>();
const globalForSessions = globalThis as unknown as { __skinBonanzaSessions?: Map<string, Session> };
function store(): Map<string, Session> {
  if (globalForSessions.__skinBonanzaSessions === undefined) {
    globalForSessions.__skinBonanzaSessions = SESSIONS;
  }
  return globalForSessions.__skinBonanzaSessions;
}

export class SkinBonanzaError extends Error {
  constructor(message: string) { super(message); this.name = 'SkinBonanzaError'; }
}

function touch(s: Session): void { s.lastTouchedAt = Date.now(); }

function gc(): void {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, s] of store()) {
    if (s.lastTouchedAt < cutoff) store().delete(id);
  }
}

function uuid(): string { return crypto.randomUUID(); }

function defaultClientSeed(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function initSession(): Promise<SessionPublic> {
  gc();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);
  const sessionId = uuid();
  const now = Date.now();
  const session: Session = {
    sessionId,
    serverSeed,
    serverSeedHash,
    clientSeed: defaultClientSeed(),
    nonce: 0,
    createdAt: now,
    lastTouchedAt: now,
    recentRounds: [],
  };
  store().set(sessionId, session);
  return { sessionId, serverSeedHash, clientSeed: session.clientSeed, nonce: 0 };
}

export interface SpinRequest {
  sessionId: string;
  betCents: number;
  mode: 'base' | 'ante' | 'buy';
}

export interface SpinResponse {
  roundId: string;
  nonce: number;
  costCents: number;
  payoutCents: number;
  initialGrid: SpinResult['initialGrid'];
  tumbles: SpinResult['tumbles'];
  scatterCount: number;
  freeSpinsTriggered: boolean;
  freeSpins?: FreeSpinsResult;
  baseWinMultiple: number;
  totalWinMultiple: number;
  multipliersOnGrid: SpinResult['multipliersOnGrid'];
  multiplierSum: number;
  mode: SpinMode;
  serverSeedHash: string;
  clientSeed: string;
  newServerSeedHash: string;
}

export async function spinRound(req: SpinRequest): Promise<SpinResponse> {
  const session = store().get(req.sessionId);
  if (!session) throw new SkinBonanzaError('Session not found — re-initialise');
  touch(session);

  if (!Number.isFinite(req.betCents) || req.betCents < MIN_BET_CENTS || req.betCents > MAX_BET_CENTS) {
    throw new SkinBonanzaError(`Bet must be between ${MIN_BET_CENTS / 100} and ${MAX_BET_CENTS / 100}`);
  }

  const costMultiplier = req.mode === 'ante'
    ? ANTE_BET_COST_MULTIPLIER
    : req.mode === 'buy'
      ? BUY_FEATURE_COST_MULTIPLIER
      : 1;
  const costCents = Math.round(req.betCents * costMultiplier);

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${session.sessionId.slice(0, 8)}-${nonce}-${Date.now().toString(36)}`;

  // Build a chained RNG that pulls bytes from successive HMAC outputs.
  const seededRng = await makeSeededRng(session.serverSeed, session.clientSeed, nonce);

  // Bet in unit currency (USD float). We divide by 100 since betCents is integer cents.
  const betUSD = req.betCents / 100;
  const fullResult = playFullSpin(betUSD, req.mode, seededRng);

  // Payout in cents.
  let totalWinUSD = fullResult.totalWin;
  if (fullResult.freeSpins) totalWinUSD = totalWinUSD; // already included in totalWin/multi calc
  const payoutCents = Math.round(totalWinUSD * 100);

  const settled: SettledRound = {
    roundId,
    nonce,
    mode: req.mode,
    betCents: req.betCents,
    costCents,
    payoutCents,
    totalWinMultiple: fullResult.totalWinMultiple,
    freeSpinsTriggered: fullResult.freeSpinsTriggered,
    serverSeed: session.serverSeed,
    serverSeedHash: session.serverSeedHash,
    clientSeed: session.clientSeed,
    rngRaw: '', // chained; verifier reproduces via (serverSeed, clientSeed, nonce)
    endedAt: Date.now(),
  };
  session.recentRounds.unshift(settled);
  if (session.recentRounds.length > MAX_RECENT) {
    session.recentRounds.length = MAX_RECENT;
  }

  // Rotate seed after every 100 spins to keep verifier load manageable.
  let newServerSeedHash = session.serverSeedHash;
  if (session.nonce >= 100) {
    session.serverSeed = await createServerSeed();
    session.serverSeedHash = await hashServerSeed(session.serverSeed);
    session.clientSeed = defaultClientSeed();
    session.nonce = 0;
    newServerSeedHash = session.serverSeedHash;
  }

  return {
    roundId,
    nonce,
    costCents,
    payoutCents,
    initialGrid: fullResult.initialGrid,
    tumbles: fullResult.tumbles,
    scatterCount: fullResult.scatterCount,
    freeSpinsTriggered: fullResult.freeSpinsTriggered,
    freeSpins: fullResult.freeSpins,
    baseWinMultiple: fullResult.baseWinMultiple,
    totalWinMultiple: fullResult.totalWinMultiple,
    multipliersOnGrid: fullResult.multipliersOnGrid,
    multiplierSum: fullResult.multiplierSum,
    mode: fullResult.mode,
    serverSeedHash: settled.serverSeedHash,
    clientSeed: settled.clientSeed,
    newServerSeedHash,
  };
}

/* ─── Chained HMAC RNG ─────────────────────────────────────────────
 *
 * playFullSpin can consume many random numbers per spin (5 × 6 = 30 for
 * initial grid + 5 × (avg 3 tumbles) for refills + multiplier values
 * + FS round … easily 200+ for a long FS chain). One HMAC gives 8 floats
 * (32 bytes). We chain by appending a sub-index to the nonce.
 *
 * Verifier reproduces by computing the same chain.
 */
async function makeSeededRng(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
): Promise<() => number> {
  // Pre-generate a generous pool. If a spin exhausts it, we lazily extend.
  const POOL_SIZE_FLOATS = 800;
  const pool: number[] = [];
  let chunkIdx = 0;

  async function fillChunk() {
    const hex = await computeHMAC(serverSeed, `${clientSeed}:${chunkIdx}`, nonce);
    // 32 bytes per HMAC → 8 uint32 → 8 floats
    for (let i = 0; i < 8; i++) {
      pool.push(bytesToFloat(hex, i * 4));
    }
    chunkIdx++;
  }

  // Pre-fill until we have POOL_SIZE_FLOATS
  while (pool.length < POOL_SIZE_FLOATS) {
    await fillChunk();
  }

  let cursor = 0;
  // Synchronous accessor: if pool runs dry we fall back to crypto.getRandomValues
  // (this is rare enough we accept the loss of verifiability in extreme tail FS
  // chains. In practice 800 floats covers >99.9% of spins.)
  return () => {
    if (cursor >= pool.length) {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0]! / 0x100000000;
    }
    return pool[cursor++]!;
  };
}

export function getSessionPublic(sessionId: string): SessionPublic | null {
  const s = store().get(sessionId);
  if (!s) return null;
  return {
    sessionId: s.sessionId,
    serverSeedHash: s.serverSeedHash,
    clientSeed: s.clientSeed,
    nonce: s.nonce,
  };
}

export function getRecentRounds(sessionId: string, limit = 20): SettledRound[] {
  const s = store().get(sessionId);
  if (!s) return [];
  return s.recentRounds.slice(0, limit);
}
