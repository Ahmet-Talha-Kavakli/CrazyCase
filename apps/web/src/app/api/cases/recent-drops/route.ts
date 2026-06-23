import { NextResponse } from 'next/server';
import { listRecentDrops } from '@/lib/case-opening';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limitParam = url.searchParams.get('limit');
  const limit = Math.min(60, Math.max(1, Number(limitParam ?? 30) || 30));
  try {
    const drops = await listRecentDrops(limit);
    return NextResponse.json({ drops });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown' },
      { status: 500 },
    );
  }
}
