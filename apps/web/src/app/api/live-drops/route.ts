import { NextResponse } from 'next/server';
import { recentDrops } from '@/lib/live-drops';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit') ?? '30')));
  const since = Number(url.searchParams.get('since') ?? '0');
  const winsOnly = url.searchParams.get('winsOnly') !== 'false';
  const game = url.searchParams.get('game');
  const all = recentDrops({ limit: limit * 4, since, winsOnly });
  const drops = (game ? all.filter((d) => d.gameType === game) : all).slice(0, limit);
  return NextResponse.json({ drops });
}
