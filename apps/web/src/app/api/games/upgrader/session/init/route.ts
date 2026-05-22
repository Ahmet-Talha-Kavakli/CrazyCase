import { NextResponse } from 'next/server';
import { initSession } from '@/lib/upgrader-session';

export const dynamic = 'force-dynamic';

export async function POST() {
  const { sessionId, serverSeedHash, nonce } = await initSession();
  return NextResponse.json({ sessionId, serverSeedHash, nonce });
}
