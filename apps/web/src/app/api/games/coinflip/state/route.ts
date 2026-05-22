import { NextResponse } from 'next/server';
import { ensureLobbyRunning, snapshot, TIMINGS } from '@/lib/coinflip-lobby';

export const dynamic = 'force-dynamic';

export async function GET() {
  ensureLobbyRunning();
  return NextResponse.json({ ...snapshot(), timings: TIMINGS });
}
