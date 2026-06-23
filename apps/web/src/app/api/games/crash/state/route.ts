import { NextResponse } from 'next/server';
import { ensureRoomRunning, snapshot, TIMINGS } from '@/lib/crash-room';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureRoomRunning();
    return NextResponse.json({ ...snapshot(), timings: TIMINGS });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
