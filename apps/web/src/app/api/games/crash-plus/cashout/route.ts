import { NextResponse } from 'next/server';
import { cashoutPlayer, ensureRoomRunning } from '@/lib/crash-plus-room';

export const dynamic = 'force-dynamic';

interface Body {
  playerId?: unknown;
}

export async function POST(request: Request) {
  await ensureRoomRunning();
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.playerId !== 'string') {
    return NextResponse.json({ error: 'playerId required' }, { status: 400 });
  }
  try {
    const result = cashoutPlayer(body.playerId);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
