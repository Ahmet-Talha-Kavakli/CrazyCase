import 'server-only';
import {
  bytesToFloat,
  computeHMAC,
  createServerSeed,
  hashServerSeed,
} from '@crazycase/provably-fair';
import { SEED_CASES } from '@crazycase/game-case-opening';
import type { SkinItem, SkinRarity } from '@crazycase/core';

/**
 * Server-side Contracts session — single-player. One process = one Map.
 *
 * A *session* binds a (serverSeed, hash, nonce) tuple to a tab; sessions live
 * across multiple rounds and `nonce` increments on every `playRound`. There
 * is no long-running round state — a contract is atomic: the player submits
 * 10 source skin ids, we roll the target pool, return the result.
 *
 * Production path: this lives inside a Cloudflare Durable Object keyed by
 * user. For V1 free-play we keep it on the Vercel server side; same shape,
 * simpler host.
 *
 * Note on rarity-chain duplication: the canonical rarity chain and PF mapper
 * also live in @crazycase/game-contracts, with full unit tests. We re-inline a
 * minimal copy here because adding a new workspace package to apps/web would
 * require touching next.config.ts and package.json — both of which are
 * out-of-scope for this change. The two implementations are kept algorithmically
 * identical; the contracts package's tests gate the canonical behaviour.
 */

const RARITY_CHAIN: readonly SkinRarity[] = [
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
] as const;

export const CONTRACT_INPUT_COUNT = 10 as const;

export function nextRarity(rarity: SkinRarity): SkinRarity | null {
  const idx = RARITY_CHAIN.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_CHAIN.length - 1) return null;
  return RARITY_CHAIN[idx + 1] ?? null;
}

interface SkinPoolItem {
  skin: SkinItem;
  weight: number;
}

/** Union of all skins of each rarity across SEED_CASES (deduped by id). */
function buildPools(): Record<SkinRarity, SkinPoolItem[]> {
  const buckets: Record<SkinRarity, Map<string, SkinItem>> = {
    consumer: new Map(),
    industrial: new Map(),
    milspec: new Map(),
    restricted: new Map(),
    classified: new Map(),
    covert: new Map(),
    contraband: new Map(),
  };
  for (const c of SEED_CASES) {
    for (const entry of c.pool) {
      const bucket = buckets[entry.skin.rarity];
      if (!bucket.has(entry.skin.id)) bucket.set(entry.skin.id, entry.skin);
    }
  }
  const out: Record<SkinRarity, SkinPoolItem[]> = {
    consumer: [],
    industrial: [],
    milspec: [],
    restricted: [],
    classified: [],
    covert: [],
    contraband: [],
  };
  for (const rarity of RARITY_CHAIN) {
    out[rarity] = Array.from(buckets[rarity].values()).map((skin) => ({
      skin,
      weight: 1,
    }));
  }
  return out;
}

let CACHED_POOLS: Record<SkinRarity, SkinPoolItem[]> | null = null;
function poolsByRarity(): Record<SkinRarity, SkinPoolItem[]> {
  if (CACHED_POOLS === null) CACHED_POOLS = buildPools();
  return CACHED_POOLS;
}

function contractsRoll(rngHex: string, pool: SkinPoolItem[]): SkinPoolItem {
  if (pool.length === 0) throw new Error('contractsRoll: pool is empty');
  let total = 0;
  for (const item of pool) {
    if (item.weight <= 0) throw new Error('contractsRoll: non-positive weight');
    total += item.weight;
  }
  const target = bytesToFloat(rngHex, 0) * total;
  let cum = 0;
  for (const item of pool) {
    cum += item.weight;
    if (target < cum) return item;
  }
  return pool[pool.length - 1]!;
}

// ─── Session store ───────────────────────────────────────────────────────────

interface Session {
  sessionId: string;
  serverSeed: string;
  serverSeedHash: string;
  nonce: number;
  createdAt: number;
  lastTouchedAt: number;
}

const SESSIONS = new Map<string, Session>();
const SESSION_TTL_MS = 60 * 60 * 1000;

function uuid(): string {
  return crypto.randomUUID();
}

function touch(s: Session): void {
  s.lastTouchedAt = Date.now();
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
  return { sessionId, serverSeedHash };
}

export function getSessionPublic(
  sessionId: string,
): { sessionId: string; serverSeedHash: string; nonce: number } | undefined {
  const s = SESSIONS.get(sessionId);
  if (!s) return undefined;
  return {
    sessionId: s.sessionId,
    serverSeedHash: s.serverSeedHash,
    nonce: s.nonce,
  };
}

export interface PlayContractInput {
  sourceSkinIds: string[];
  sourceRarity: SkinRarity;
}

export interface PlayContractResult {
  roundId: string;
  wonSkinId: string;
  wonSkin: {
    id: string;
    name: string;
    weapon: string;
    exterior: string;
    rarity: SkinRarity;
    priceCC: string;
    imageUrl: string;
    statTrak?: boolean;
    souvenir?: boolean;
  };
  sourceRarity: SkinRarity;
  targetRarity: SkinRarity;
  proof: {
    serverSeedHash: string;
    clientSeed: string;
    nonce: number;
    rngRaw: string;
  };
  endedAt: number;
}

export async function playRound(
  sessionId: string,
  input: PlayContractInput,
): Promise<PlayContractResult> {
  const session = SESSIONS.get(sessionId);
  if (!session) throw new SessionError('Session not found or expired');
  touch(session);

  if (!Array.isArray(input.sourceSkinIds)) {
    throw new SessionError('sourceSkinIds must be an array');
  }
  if (input.sourceSkinIds.length !== CONTRACT_INPUT_COUNT) {
    throw new SessionError(
      `A contract requires exactly ${CONTRACT_INPUT_COUNT} source skins (got ${input.sourceSkinIds.length})`,
    );
  }
  if (new Set(input.sourceSkinIds).size !== input.sourceSkinIds.length) {
    throw new SessionError('sourceSkinIds contains duplicates');
  }
  if (!RARITY_CHAIN.includes(input.sourceRarity)) {
    throw new SessionError(`Unknown sourceRarity: ${input.sourceRarity}`);
  }
  const targetRarity = nextRarity(input.sourceRarity);
  if (targetRarity === null) {
    throw new SessionError(
      `Cannot contract rarity "${input.sourceRarity}" — it is at the top of the chain`,
    );
  }
  const pool = poolsByRarity()[targetRarity];
  if (pool.length === 0) {
    throw new SessionError(`No skins available at target rarity "${targetRarity}"`);
  }

  session.nonce += 1;
  const nonce = session.nonce;
  const roundId = `${sessionId}-${nonce}`;
  const clientSeed = `contracts-round-${nonce}`;
  const rngRaw = await computeHMAC(session.serverSeed, clientSeed, nonce);
  const winning = contractsRoll(rngRaw, pool);

  return {
    roundId,
    wonSkinId: winning.skin.id,
    wonSkin: {
      ...winning.skin,
      priceCC: winning.skin.priceCC.toString(),
    },
    sourceRarity: input.sourceRarity,
    targetRarity,
    proof: {
      serverSeedHash: session.serverSeedHash,
      clientSeed,
      nonce,
      rngRaw,
    },
    endedAt: Date.now(),
  };
}

export class SessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionError';
  }
}
