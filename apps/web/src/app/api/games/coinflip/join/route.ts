import { NextResponse } from 'next/server';
import { ensureLobbyRunning, joinCoinflip, snapshot } from '@/lib/coinflip-lobby';

export const dynamic = 'force-dynamic';

interface Body {
  playerId?: unknown;
  username?: unknown;
  coinflipId?: unknown;
}

export async function POST(request: Request) {
  ensureLobbyRunning();
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.playerId !== 'string' || typeof body.username !== 'string') {
    return NextResponse.json({ error: 'playerId and username required' }, { status: 400 });
  }
  if (typeof body.coinflipId !== 'string' || body.coinflipId === '') {
    return NextResponse.json({ error: 'coinflipId required' }, { status: 400 });
  }

  try {
    const record = joinCoinflip({
      playerId: body.playerId,
      username: body.username,
      coinflipId: body.coinflipId,
    });
    return NextResponse.json({
      ok: true,
      coinflipId: record.id,
      betCC: record.betCC.toString(),
      state: snapshot(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
