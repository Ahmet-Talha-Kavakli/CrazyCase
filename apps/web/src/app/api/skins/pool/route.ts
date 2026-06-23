import { NextResponse } from 'next/server';
import { loadSkinPool } from '@/lib/skin-pool';

export const dynamic = 'force-dynamic';
// The pool changes only when the nightly cron refreshes prices. Cache the
// response for 5 min at the edge to keep this endpoint cheap.
export const revalidate = 300;

export async function GET() {
  const items = await loadSkinPool();
  return NextResponse.json(
    { ok: true, count: items.length, items },
    {
      headers: {
        'cache-control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    },
  );
}
