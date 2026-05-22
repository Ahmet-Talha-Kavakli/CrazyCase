import { NextResponse } from 'next/server';
import { recentDrops } from '@/lib/live-drops';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(60, Math.max(1, Number(url.searchParams.get('limit') ?? '30')));
  const since = Number(url.searchParams.get('since') ?? '0');
  const winsOnly = url.searchParams.get('winsOnly') !== 'false';
  const drops = recentDrops({ limit, since, winsOnly });
  return NextResponse.json({ drops });
}
