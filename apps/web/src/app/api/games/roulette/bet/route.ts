import { NextResponse } from 'next/server';
import type { RouletteColor } from '@crazycase/game-roulette';
import { ensureRoomRunning, placeBet, snapshot } from '@/lib/roulette-room';

export const dynamic = 'force-dynamic';

interface Body {
  playerId?: unknown;
  username?: unknown;
  color?: unknown;
  amountCC?: unknown;
}

function parseColor(value: unknown): RouletteColor | null {
  if (value === 'red' || value === 'black' || value === 'green') return value;
  return null;
}

export async function POST(request: Request) {
  await ensureRoomRunning();
  const body = (await request.json().catch(() => ({}))) as Body;

  if (typeof body.playerId !== 'string' || typeof body.username !== 'string') {
    return NextResponse.json({ error: 'playerId and username required' }, { status: 400 });
  }
  const color = parseColor(body.color);
  if (color === null) {
    return NextResponse.json({ error: 'color must be red, black or green' }, { status: 400 });
  }
  if (typeof body.amountCC !== 'string' && typeof body.amountCC !== 'number') {
    return NextResponse.json({ error: 'amountCC required' }, { status: 400 });
  }
  let amountCC: bigint;
  try {
    amountCC = BigInt(body.amountCC);
  } catch {
    return NextResponse.json({ error: 'amountCC invalid' }, { status: 400 });
  }

  try {
    const result = placeBet({
      playerId: body.playerId,
      username: body.username,
      color,
      amountCC,
    });
    return NextResponse.json({ ...result, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
