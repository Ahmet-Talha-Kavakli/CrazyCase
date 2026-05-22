import { NextResponse } from 'next/server';
import { SessionError, startRound } from '@/lib/mines-session';
import { floorMultiplier, minesMultiplier, MINES_GRID_SIZE } from '@crazycase/game-mines';

export const dynamic = 'force-dynamic';

interface StartBody {
  sessionId?: unknown;
  betCC?: unknown;
  mineCount?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as StartBody;
  const { sessionId, betCC, mineCount } = body;

  if (typeof sessionId !== 'string' || typeof betCC !== 'string' || typeof mineCount !== 'number') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  let betBigint: bigint;
  try {
    betBigint = BigInt(betCC);
  } catch {
    return NextResponse.json({ error: 'betCC must be a stringified integer' }, { status: 400 });
  }
  if (betBigint < 10n) {
    return NextResponse.json({ error: 'Minimum bet is 10 CC' }, { status: 400 });
  }

  try {
    const result = await startRound(sessionId, betBigint, mineCount);
    const maxMultiplier = floorMultiplier(
      minesMultiplier(MINES_GRID_SIZE - mineCount, mineCount),
    );
    const nextMultiplier = floorMultiplier(minesMultiplier(1, mineCount));
    return NextResponse.json({
      roundId: result.roundId,
      mineCount: result.mineCount,
      nonce: result.nonce,
      serverSeedHash: result.serverSeedHash,
      currentMultiplier: 1.0,
      nextMultiplier,
      maxMultiplier,
    });
  } catch (err) {
    if (err instanceof SessionError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
