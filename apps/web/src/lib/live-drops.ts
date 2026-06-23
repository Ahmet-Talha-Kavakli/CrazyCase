import 'server-only';

/**
 * Global live drops feed. Module-level ring buffer of recent wins from every
 * game; UI polls /api/live-drops for the ticker that runs across all pages.
 *
 * Production path: in a multi-process deployment this state belongs in a
 * Cloudflare Durable Object (or Redis pub/sub). For V1 the singleton lives in
 * the Next.js server process and the polling interval is short enough that
 * users see drops within ~1.5s of settlement.
 */

export type LiveDropGame =
  | 'case-opening'
  | 'case-battles'
  | 'crash'
  | 'lava'
  | 'roulette'
  | 'mines'
  | 'coinflip'
  | 'plinko'
  | 'dice'
  | 'tower'
  | 'contracts'
  | 'upgrader';

export interface LiveDrop {
  id: string;
  playerId: string;
  username: string;
  gameType: LiveDropGame;
  /** Short label for the outcome — skin name, "2.40×", "Bust", etc. */
  outcomeLabel: string;
  /** Multiplier achieved, if applicable. */
  multiplier?: number;
  /** Net win in CC (payout − bet). Positive = win, negative = loss. */
  netCC: string;
  payoutCC: string;
  /** Optional metadata used by the ticker for richer rendering. */
  rarity?: string;
  skinImageUrl?: string;
  timestamp: number;
}

const RING_SIZE = 200;

const globalForFeed = globalThis as unknown as { __liveDrops?: LiveDrop[] };

function feed(): LiveDrop[] {
  if (globalForFeed.__liveDrops === undefined) globalForFeed.__liveDrops = [];
  return globalForFeed.__liveDrops;
}

function nextId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function pushLiveDrop(input: Omit<LiveDrop, 'id' | 'timestamp'>): LiveDrop {
  const drop: LiveDrop = {
    ...input,
    id: nextId(),
    timestamp: Date.now(),
  };
  const list = feed();
  list.unshift(drop);
  if (list.length > RING_SIZE) list.length = RING_SIZE;
  return drop;
}

export interface RecentDropsOptions {
  limit?: number;
  since?: number;
  minNetCC?: bigint;
  /** Filter to drops with positive net only. Default true so the ticker shows wins, not losses. */
  winsOnly?: boolean;
}

export function recentDrops(opts: RecentDropsOptions = {}): LiveDrop[] {
  const limit = opts.limit ?? 30;
  const since = opts.since ?? 0;
  const minNet = opts.minNetCC ?? 0n;
  const winsOnly = opts.winsOnly ?? true;
  const out: LiveDrop[] = [];
  for (const drop of feed()) {
    if (drop.timestamp <= since) break;
    const net = BigInt(drop.netCC);
    if (winsOnly && net <= 0n) continue;
    if (net < minNet) continue;
    out.push(drop);
    if (out.length >= limit) break;
  }
  return out;
}
