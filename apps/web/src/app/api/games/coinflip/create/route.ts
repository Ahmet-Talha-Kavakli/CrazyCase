import { NextResponse } from 'next/server';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { createCoinflip, ensureLobbyRunning, snapshot } from '@/lib/coinflip-lobby';

export const dynamic = 'force-dynamic';

interface Body {
  playerId?: unknown;
  username?: unknown;
  side?: unknown;
  betCC?: unknown;
}

function parseSide(raw: unknown): CoinflipSide | null {
  if (raw === 'T' || raw === 'CT') return raw;
  return null;
}

export async function POST(request: Request) {
  ensureLobbyRunning();
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.playerId !== 'string' || typeof body.username !== 'string') {
    return NextResponse.json({ error: 'playerId and username required' }, { status: 400 });
  }
  const side = parseSide(body.side);
  if (side === null) {
    return NextResponse.json({ error: 'side must be "T" or "CT"' }, { status: 400 });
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
  if (betCC <= 0n) {
    return NextResponse.json({ error: 'betCC must be positive' }, { status: 400 });
  }

  try {
    const record = await createCoinflip({
      playerId: body.playerId,
      username: body.username,
      side,
      betCC,
    });
    return NextResponse.json({ ok: true, coinflipId: record.id, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
