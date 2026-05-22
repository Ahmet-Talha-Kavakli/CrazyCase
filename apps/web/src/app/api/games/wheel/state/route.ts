import { NextResponse } from 'next/server';
import { ensureRoomRunning, snapshot, TIMINGS } from '@/lib/wheel-room';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureRoomRunning();
  return NextResponse.json({ ...snapshot(), timings: TIMINGS });
}
