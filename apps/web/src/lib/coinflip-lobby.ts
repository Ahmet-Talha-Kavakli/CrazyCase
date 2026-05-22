import 'server-only';
import { CoinflipEngine, coinflipResult, type CoinflipSide } from '@crazycase/game-coinflip';
import { createServerSeed, hashServerSeed, computeHMAC } from '@crazycase/provably-fair';
import type { Player, RoundContext } from '@crazycase/core';
import { pushLiveDrop } from './live-drops';

/**
 * Coinflip lobby — server-side singleton state.
 *
 * Unlike Crash (which is one continuously-looping room), Coinflip is a LOBBY
 * of individual 1v1 matches. Anyone can create a coinflip and pick a side; the
 * coinflip stays "open" until a second player joins on the opposite side. When
 * the second player joins we transition into a brief animation window, then
 * settle via the engine and reveal the server seed.
 *
 * Production path: the per-coinflip state moves into a Cloudflare Durable
 * Object keyed on the coinflip id. The lobby index lives in KV or D1. Public
 * API of this module (createCoinflip / joinCoinflip / snapshot) stays the same.
 */

const TICK_INTERVAL_MS = 200;
/** How long the coin-flip animation runs before the result is revealed. */
export const FIGHT_DURATION_MS = 4_500;
/** Settled coinflips are kept in "recent" for this long; then archived. */
const SETTLED_RETENTION_MS = 90_000;
/** Open coinflips with no joiner after this long auto-expire. */
const OPEN_EXPIRY_MS = 10 * 60_000;
/** How many recent settled coinflips the snapshot returns. */
const MAX_RECENT = 20;
/** Cap on archived list so memory stays bounded across hours of uptime. */
const MAX_ARCHIVED = 200;

export type CoinflipState = 'open' | 'fighting' | 'settled' | 'archived';

export interface CoinflipParticipant {
  playerId: string;
  username: string;
}

export interface CoinflipRecord {
  id: string;
  createdAt: number;
  createdBy: CoinflipParticipant;
  /** Side that the creator chose. */
  side: CoinflipSide;
  betCC: bigint;
  /** Set once a joiner arrives. They automatically take the opposite side. */
  opponent: CoinflipParticipant | null;
  joinedAt: number | null;
  /** Lifecycle phase. */
  state: CoinflipState;
  /** PF: hash of the server seed, exposed up-front. */
  serverSeedHash: string;
  /** PF: the server seed itself — held back until settled, then revealed. */
  serverSeed: string;
  /** PF: deterministic client seed (= coinflip id). */
  clientSeed: string;
  /** PF: nonce (0 for single-shot per coinflip). */
  nonce: number;
  /** Result populated when settled. */
  result: {
    winnerSide: CoinflipSide;
    winnerId: string;
    payoutCC: bigint;
    rngParity: 0 | 1;
    rngRaw: string;
  } | null;
  fightStartedAt: number | null;
  settledAt: number | null;
  /** Same as serverSeed once revealed; null while in flight. */
  revealedServerSeed: string | null;
}

export interface CoinflipSerialised {
  id: string;
  createdAt: number;
  createdBy: CoinflipParticipant;
  side: CoinflipSide;
  betCC: string;
  opponent: CoinflipParticipant | null;
  joinedAt: number | null;
  state: CoinflipState;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  revealedServerSeed: string | null;
  result: {
    winnerSide: CoinflipSide;
    winnerId: string;
    payoutCC: string;
    rngParity: 0 | 1;
    rngRaw: string;
  } | null;
  fightStartedAt: number | null;
  settledAt: number | null;
}

interface LobbyState {
  coinflips: Map<string, CoinflipRecord>;
  loopHandle: ReturnType<typeof setInterval> | null;
  /** Monotonic counter so back-to-back creates get distinct ids even at the same ms. */
  idCounter: number;
}

const globalForLobby = globalThis as unknown as { __coinflipLobby?: LobbyState };
const engine = new CoinflipEngine();

function lobby(): LobbyState {
  if (globalForLobby.__coinflipLobby === undefined) {
    globalForLobby.__coinflipLobby = {
      coinflips: new Map(),
      loopHandle: null,
      idCounter: 0,
    };
  }
  return globalForLobby.__coinflipLobby;
}

export function ensureLobbyRunning(): void {
  const l = lobby();
  if (l.loopHandle === null) {
    l.loopHandle = setInterval(tick, TICK_INTERVAL_MS);
  }
}

function nextId(): string {
  const l = lobby();
  l.idCounter += 1;
  // Compact, URL-safe, sortable-ish id. Random suffix guards against any
  // wall-clock collisions when the process restarts.
  const ts = Date.now().toString(36);
  const seq = l.idCounter.toString(36);
  const rand = Math.floor(Math.random() * 0xffff).toString(36);
  return `cf-${ts}-${seq}-${rand}`;
}

export interface CreateCoinflipInput {
  playerId: string;
  username: string;
  side: CoinflipSide;
  betCC: bigint;
}

export async function createCoinflip(input: CreateCoinflipInput): Promise<CoinflipRecord> {
  ensureLobbyRunning();
  const l = lobby();

  if (input.side !== 'T' && input.side !== 'CT') {
    throw new Error('Geçersiz taraf. T ya da CT seçmelisin.');
  }
  if (input.betCC < 10n) {
    throw new Error('En düşük bahis 10 CC.');
  }
  if (input.betCC > 10_000_000n) {
    throw new Error('En yüksek bahis 10.000.000 CC.');
  }
  // Limit how many open coinflips one player can have at once. Keeps the
  // lobby from being flooded by a single client.
  let openByMe = 0;
  for (const cf of l.coinflips.values()) {
    if (cf.state === 'open' && cf.createdBy.playerId === input.playerId) {
      openByMe += 1;
      if (openByMe >= 3) {
        throw new Error('Aynı anda en fazla 3 açık coinflip oluşturabilirsin.');
      }
    }
  }

  const id = nextId();
  const serverSeed = await createServerSeed();
  const serverSeedHash = await hashServerSeed(serverSeed);

  const record: CoinflipRecord = {
    id,
    createdAt: Date.now(),
    createdBy: { playerId: input.playerId, username: input.username },
    side: input.side,
    betCC: input.betCC,
    opponent: null,
    joinedAt: null,
    state: 'open',
    serverSeed,
    serverSeedHash,
    clientSeed: id,
    nonce: 0,
    result: null,
    fightStartedAt: null,
    settledAt: null,
    revealedServerSeed: null,
  };
  l.coinflips.set(id, record);
  return record;
}

export interface JoinCoinflipInput {
  playerId: string;
  username: string;
  coinflipId: string;
}

export function joinCoinflip(input: JoinCoinflipInput): CoinflipRecord {
  ensureLobbyRunning();
  const l = lobby();
  const cf = l.coinflips.get(input.coinflipId);
  if (cf === undefined) {
    throw new Error('Bu coinflip artık mevcut değil.');
  }
  if (cf.state !== 'open') {
    throw new Error('Bu coinflip şu anda kapalı.');
  }
  if (cf.createdBy.playerId === input.playerId) {
    throw new Error('Kendi coinflip’ine katılamazsın.');
  }
  cf.opponent = { playerId: input.playerId, username: input.username };
  cf.joinedAt = Date.now();
  cf.state = 'fighting';
  cf.fightStartedAt = Date.now();
  return cf;
}

async function settleCoinflip(cf: CoinflipRecord): Promise<void> {
  if (cf.state !== 'fighting' || cf.opponent === null) return;

  const creator: Player = { id: cf.createdBy.playerId, username: cf.createdBy.username };
  const opponent: Player = { id: cf.opponent.playerId, username: cf.opponent.username };
  const ctx: RoundContext<{ creatorId: string; creatorSide: CoinflipSide; betCC: bigint }> = {
    roundId: cf.id,
    gameType: 'coinflip',
    players: [creator, opponent],
    bets: { [creator.id]: cf.betCC, [opponent.id]: cf.betCC },
    seeds: {
      serverSeed: cf.serverSeed,
      serverSeedHash: cf.serverSeedHash,
      clientSeed: cf.clientSeed,
      nonce: cf.nonce,
    },
    input: { creatorId: creator.id, creatorSide: cf.side, betCC: cf.betCC },
    startedAt: cf.fightStartedAt ?? Date.now(),
  };

  const outcome = await engine.computeOutcome(ctx);
  cf.result = {
    winnerSide: outcome.result.winnerSide,
    winnerId: outcome.result.winnerId,
    payoutCC: outcome.result.payoutCC,
    rngParity: outcome.result.rngParity,
    rngRaw: outcome.rngRaw,
  };
  cf.state = 'settled';
  cf.settledAt = Date.now();
  cf.revealedServerSeed = cf.serverSeed;

  // Live drop for the winner.
  const winnerUsername =
    outcome.result.winnerId === creator.id ? cf.createdBy.username : (cf.opponent?.username ?? 'Player');
  const netCC = outcome.result.payoutCC - cf.betCC;
  if (netCC > 0n) {
    pushLiveDrop({
      playerId: outcome.result.winnerId,
      username: winnerUsername,
      gameType: 'coinflip',
      outcomeLabel: `${outcome.result.winnerSide} won`,
      netCC: netCC.toString(),
      payoutCC: outcome.result.payoutCC.toString(),
    });
  }
}

function tick(): void {
  const l = lobby();
  const now = Date.now();
  const settlements: CoinflipRecord[] = [];
  const expired: string[] = [];
  for (const cf of l.coinflips.values()) {
    if (cf.state === 'fighting' && cf.fightStartedAt !== null) {
      if (now - cf.fightStartedAt >= FIGHT_DURATION_MS) {
        settlements.push(cf);
      }
    } else if (cf.state === 'settled' && cf.settledAt !== null) {
      if (now - cf.settledAt >= SETTLED_RETENTION_MS) {
        cf.state = 'archived';
      }
    } else if (cf.state === 'open') {
      if (now - cf.createdAt >= OPEN_EXPIRY_MS) {
        expired.push(cf.id);
      }
    }
  }
  for (const cf of settlements) {
    // Fire-and-forget: settle does crypto work but never throws under normal
    // operation. Errors get logged and the coinflip is dropped to archived.
    void settleCoinflip(cf).catch((err) => {
      console.error('coinflip-lobby: settleCoinflip failed', cf.id, err);
      cf.state = 'archived';
      cf.settledAt = now;
    });
  }
  for (const id of expired) {
    l.coinflips.delete(id);
  }
  // Cap archived count so memory stays bounded.
  let archived = 0;
  const archivedIds: string[] = [];
  for (const cf of l.coinflips.values()) {
    if (cf.state === 'archived') {
      archived += 1;
      archivedIds.push(cf.id);
    }
  }
  if (archived > MAX_ARCHIVED) {
    // Sort by settledAt asc (oldest first) and drop the oldest excess.
    archivedIds
      .map((id) => l.coinflips.get(id)!)
      .sort((a, b) => (a.settledAt ?? 0) - (b.settledAt ?? 0))
      .slice(0, archived - MAX_ARCHIVED)
      .forEach((cf) => l.coinflips.delete(cf.id));
  }
}

export interface LobbySnapshot {
  open: CoinflipSerialised[];
  active: CoinflipSerialised[];
  recent: CoinflipSerialised[];
}

function serialise(cf: CoinflipRecord): CoinflipSerialised {
  return {
    id: cf.id,
    createdAt: cf.createdAt,
    createdBy: cf.createdBy,
    side: cf.side,
    betCC: cf.betCC.toString(),
    opponent: cf.opponent,
    joinedAt: cf.joinedAt,
    state: cf.state,
    serverSeedHash: cf.serverSeedHash,
    clientSeed: cf.clientSeed,
    nonce: cf.nonce,
    revealedServerSeed: cf.revealedServerSeed,
    result:
      cf.result === null
        ? null
        : {
            winnerSide: cf.result.winnerSide,
            winnerId: cf.result.winnerId,
            payoutCC: cf.result.payoutCC.toString(),
            rngParity: cf.result.rngParity,
            rngRaw: cf.result.rngRaw,
          },
    fightStartedAt: cf.fightStartedAt,
    settledAt: cf.settledAt,
  };
}

export function snapshot(): LobbySnapshot {
  ensureLobbyRunning();
  const l = lobby();
  const open: CoinflipRecord[] = [];
  const active: CoinflipRecord[] = [];
  const recent: CoinflipRecord[] = [];
  for (const cf of l.coinflips.values()) {
    if (cf.state === 'open') open.push(cf);
    else if (cf.state === 'fighting') active.push(cf);
    else if (cf.state === 'settled') recent.push(cf);
  }
  // Sort: open by newest first, active by fightStartedAt newest first, recent
  // by settledAt newest first.
  open.sort((a, b) => b.createdAt - a.createdAt);
  active.sort((a, b) => (b.fightStartedAt ?? 0) - (a.fightStartedAt ?? 0));
  recent.sort((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0));
  return {
    open: open.map(serialise),
    active: active.map(serialise),
    recent: recent.slice(0, MAX_RECENT).map(serialise),
  };
}

/**
 * Test/dev hook — drops all coinflip state. Not exported to clients.
 */
export function _resetLobbyForTesting(): void {
  const l = lobby();
  l.coinflips.clear();
  l.idCounter = 0;
  if (l.loopHandle !== null) {
    clearInterval(l.loopHandle);
    l.loopHandle = null;
  }
}

export const TIMINGS = {
  fightMs: FIGHT_DURATION_MS,
  settledRetentionMs: SETTLED_RETENTION_MS,
  openExpiryMs: OPEN_EXPIRY_MS,
} as const;
