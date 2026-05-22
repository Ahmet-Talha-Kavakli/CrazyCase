import { NextResponse } from 'next/server';
import { ensureRoomRunning, placeBet, snapshot } from '@/lib/crash-plus-room';

export const dynamic = 'force-dynamic';

interface Body {
  playerId?: unknown;
  username?: unknown;
  betCC?: unknown;
  autoCashout?: unknown;
}

export async function POST(request: Request) {
  await ensureRoomRunning();
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.playerId !== 'string' || typeof body.username !== 'string') {
    return NextResponse.json({ error: 'playerId and username required' }, { status: 400 });
  }
  if (typeof body.betCC !== 'string' && typeof body.betCC !== 'number') {
    return NextResponse.json({ error: 'betCC required' }, { status: 400 });
  }
  let betCC: bigint;
  try {
    betCC = BigInt(body.betCC);
  } catch {
    return NextResponse.json({ error: 'betCC invalid' }, { status: 400 });
  }
  const autoCashout =
    typeof body.autoCashout === 'number' && Number.isFinite(body.autoCashout)
      ? body.autoCashout
      : undefined;

  try {
    const result = placeBet({
      playerId: body.playerId,
      username: body.username,
      betCC,
      autoCashout,
    });
    return NextResponse.json({ ...result, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
