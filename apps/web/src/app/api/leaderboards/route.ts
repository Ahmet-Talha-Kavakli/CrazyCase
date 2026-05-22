import { NextResponse } from 'next/server';
import { recentDrops, type LiveDrop } from '@/lib/live-drops';

export const dynamic = 'force-dynamic';

interface AggregatedPlayer {
  playerId: string;
  username: string;
  totalNetCC: string;
  rounds: number;
  biggestWinCC: string;
  biggestMultiplier: number | null;
  lastWinAt: number;
}

function aggregateByPlayer(drops: LiveDrop[]): AggregatedPlayer[] {
  const map = new Map<string, AggregatedPlayer>();
  for (const drop of drops) {
    const net = BigInt(drop.netCC);
    if (net <= 0n) continue;
    const existing = map.get(drop.playerId);
    if (existing === undefined) {
      map.set(drop.playerId, {
        playerId: drop.playerId,
        username: drop.username,
        totalNetCC: net.toString(),
        rounds: 1,
        biggestWinCC: net.toString(),
        biggestMultiplier: drop.multiplier ?? null,
        lastWinAt: drop.timestamp,
      });
    } else {
      const total = BigInt(existing.totalNetCC) + net;
      const biggest = BigInt(existing.biggestWinCC);
      existing.totalNetCC = total.toString();
      existing.rounds += 1;
      if (net > biggest) existing.biggestWinCC = net.toString();
      if (drop.multiplier !== undefined && (existing.biggestMultiplier === null || drop.multiplier > existing.biggestMultiplier)) {
        existing.biggestMultiplier = drop.multiplier;
      }
      existing.lastWinAt = Math.max(existing.lastWinAt, drop.timestamp);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const an = BigInt(a.totalNetCC);
    const bn = BigInt(b.totalNetCC);
    return bn > an ? 1 : bn < an ? -1 : 0;
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const game = url.searchParams.get('game');
  const window = url.searchParams.get('window') ?? '24h';
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? '20')));

  const allDrops = recentDrops({ limit: 200, winsOnly: true });
  const cutoff =
    window === '1h'
      ? Date.now() - 60 * 60 * 1000
      : window === '24h'
        ? Date.now() - 24 * 60 * 60 * 1000
        : window === '7d'
          ? Date.now() - 7 * 24 * 60 * 60 * 1000
          : 0;

  const filtered = allDrops.filter(
    (d) => d.timestamp >= cutoff && (game === null || d.gameType === game),
  );

  const byNet = aggregateByPlayer(filtered).slice(0, limit);
  const byMultiplier = filtered
    .filter((d) => d.multiplier !== undefined)
    .sort((a, b) => (b.multiplier ?? 0) - (a.multiplier ?? 0))
    .slice(0, limit);

  return NextResponse.json({ byNet, byMultiplier });
}
