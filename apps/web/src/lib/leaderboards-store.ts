'use client';

/* ─── Race types & config ────────────────────────────────────────────── */

export type RaceType = 'daily' | 'weekly' | 'monthly';

export interface RaceConfig {
  type: RaceType;
  label: string;
  /** Prize pool in CC. */
  poolCC: number;
  /** Number of prize-eligible positions. */
  topN: number;
  /** Reset interval in ms. */
  resetMs: number;
}

export const RACES: Record<RaceType, RaceConfig> = {
  daily:  { type: 'daily',   label: 'Günlük',   poolCC:    500_000, topN: 100, resetMs: 24 * 3600 * 1000 },
  weekly: { type: 'weekly',  label: 'Haftalık', poolCC:  2_500_000, topN: 250, resetMs: 7 * 24 * 3600 * 1000 },
  monthly:{ type: 'monthly', label: 'Aylık',    poolCC: 10_000_000, topN: 500, resetMs: 30 * 24 * 3600 * 1000 },
};

/* ─── Prize distribution ─────────────────────────────────────────────── */

/**
 * For a given race, what does rank N win?
 * Curve targets:
 *   #1: 20% of pool
 *   #2: 12% of pool
 *   #3:  8% of pool
 *   #4–#10:  3% each (= 21% combined for ranks 4..10)
 *   #11–#25: 1.2% each (= 18% for 15 ranks)
 *   #26–#50: 0.56% each (= 14% for 25 ranks)
 *   #51–#100: 0.16% each (= 8% for 50 ranks)
 *   #101–#topN: remaining pool / count
 */
export function prizeForRank(rank: number, race: RaceConfig): number {
  if (rank < 1 || rank > race.topN) return 0;
  const p = race.poolCC;
  if (rank === 1) return Math.floor(p * 0.20);
  if (rank === 2) return Math.floor(p * 0.12);
  if (rank === 3) return Math.floor(p * 0.08);
  if (rank <= 10) return Math.floor(p * 0.03);
  if (rank <= 25) return Math.floor(p * 0.012);
  if (rank <= 50) return Math.floor(p * 0.0056);
  if (rank <= 100) return Math.floor(p * 0.0016);
  // Tail — split remaining ~3% equally among 101..topN
  const tailCount = race.topN - 100;
  if (tailCount <= 0) return 0;
  return Math.max(100, Math.floor((p * 0.03) / tailCount));
}

/* ─── Mock leaderboard data ──────────────────────────────────────────── */

/* In V1 there's no real wager telemetry across players. Generate a
 * deterministic but plausible leaderboard so the page feels alive. */

const USERNAMES = [
  'Cypher', 'Velocity', 'NinjaGG', 'BulletTime', 'CryptoKid', 'Phantom',
  'NeonBlade', 'KnifeKing', 'AlphaWolf', 'SkinMaster', 'LuckyShot', 'KaramBoss',
  'FuriousK', 'BetMaster', 'SilentHunt', 'ChromaPro', 'Whirlwind', 'BlazeStorm',
  'TitanShot', 'GhostFire', 'StealthAce', 'NovaBlast', 'IronCobra', 'HighStakes',
  'DiamondHand', 'MaxFury', 'ZeroPing', 'PowerPlay', 'RoyalFlush', 'StormChaser',
  'WildJoker', 'AceClimb', 'MysticEdge', 'BoldBet', 'QuickStrike', 'GoldRush',
  'NightOwl', 'CrimsonAce', 'SaberStrike', 'EternalGlow', 'TurboJack', 'ViperKing',
  'EchoBlade', 'PixelPirate', 'NeonNinja', 'CSPlayer', 'RushHour', 'FlashGod',
  'OmegaForce', 'PrimeAce',
];

const AVATAR_COLORS = ['#10b981', '#fbbf24', '#a855f7', '#ec4899', '#38bdf8', '#f87171', '#84cc16'];

export interface LeaderRow {
  rank: number;
  name: string;
  /** Hex color for the avatar circle. */
  avatarColor: string;
  /** Score in CC (wager). */
  scoreCC: number;
  /** Prize in CC for this rank. */
  prizeCC: number;
}

/** Deterministic seed-based PRNG so the list is stable per-race-period. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a mock leaderboard. The shape mimics a real race: top players
 * have wildly higher wager than the tail. Numbers are deterministic per
 * `seed` so the same race period shows the same standings to everyone.
 */
export function generateLeaderboard(race: RaceConfig, seed: number): LeaderRow[] {
  const rng = mulberry32(seed);
  const total = race.topN;
  const rows: LeaderRow[] = [];
  // Top score depends on race type — bigger races have bigger top scores
  const topScore =
    race.type === 'daily' ? 8_000_000 :
    race.type === 'weekly' ? 50_000_000 :
    250_000_000;

  for (let i = 1; i <= total; i++) {
    // Score falls off ~ exponentially. Add small jitter so it doesn't look uniform.
    const t = (i - 1) / total;
    const baseFraction = Math.pow(1 - t, 1.6);
    const jitter = 1 + (rng() - 0.5) * 0.08;
    const score = Math.max(100, Math.floor(topScore * baseFraction * jitter));
    const nameIdx = Math.floor(rng() * USERNAMES.length);
    const suffix = Math.floor(rng() * 99);
    rows.push({
      rank: i,
      name: `${USERNAMES[nameIdx]!}${suffix}`,
      avatarColor: AVATAR_COLORS[Math.floor(rng() * AVATAR_COLORS.length)]!,
      scoreCC: score,
      prizeCC: prizeForRank(i, race),
    });
  }
  // Ensure scores are non-increasing (sort defensively in case jitter flipped)
  rows.sort((a, b) => b.scoreCC - a.scoreCC).forEach((r, idx) => {
    r.rank = idx + 1;
    r.prizeCC = prizeForRank(r.rank, race);
  });
  return rows;
}

/* ─── Race period helpers ────────────────────────────────────────────── */

export function raceEndsAt(type: RaceType): number {
  const now = new Date();
  if (type === 'daily') {
    const d = new Date(now);
    d.setUTCHours(24, 0, 0, 0);
    return d.getTime();
  }
  if (type === 'weekly') {
    const d = new Date(now);
    const day = d.getUTCDay();
    const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7;
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + daysUntilMonday);
    return d.getTime();
  }
  // monthly: 1st of next month
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.getTime();
}

/** Deterministic seed per race period — same period = same standings */
export function racePeriodSeed(type: RaceType): number {
  const now = new Date();
  if (type === 'daily') {
    return now.getUTCFullYear() * 10000 + now.getUTCMonth() * 100 + now.getUTCDate();
  }
  if (type === 'weekly') {
    const start = Date.UTC(now.getUTCFullYear(), 0, 1);
    const days = Math.floor((now.getTime() - start) / 86_400_000);
    const week = Math.floor((days + new Date(start).getUTCDay()) / 7);
    return now.getUTCFullYear() * 100 + week;
  }
  return now.getUTCFullYear() * 100 + now.getUTCMonth() + 1;
}

/* ─── Self position helper ───────────────────────────────────────────── */

/**
 * Pretend the player is somewhere in the lower half of the leaderboard.
 * Returns null if the user has no wager yet (currentWagerCC === 0).
 */
export function selfPosition(rows: LeaderRow[], currentWagerCC: number, race: RaceConfig): {
  rank: number; scoreCC: number; prizeCC: number;
} | null {
  if (currentWagerCC <= 0) return null;
  // Find the first row whose score is <= currentWager. The user sits just above it.
  let rank = rows.length + 1;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.scoreCC <= currentWagerCC) {
      rank = i + 1;
      break;
    }
  }
  // If rank > topN, no prize
  const prizeCC = rank <= race.topN ? prizeForRank(rank, race) : 0;
  return { rank, scoreCC: currentWagerCC, prizeCC };
}
