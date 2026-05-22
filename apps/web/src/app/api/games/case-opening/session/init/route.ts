import { NextResponse } from 'next/server';
import { initSession } from '@/lib/case-opening-session';

export const dynamic = 'force-dynamic';

export async function POST() {
  const { sessionId, serverSeedHash } = await initSession();
  return NextResponse.json({ sessionId, serverSeedHash, nonce: 0 });
}
