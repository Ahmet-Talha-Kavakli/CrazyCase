import { NextResponse } from 'next/server';
import { ensureRoomRunning, snapshot } from '@/lib/lava-room';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureRoomRunning();
  return NextResponse.json(snapshot());
}
