import { NextResponse } from 'next/server';
import { SessionError, startRound } from '@/lib/tower-session';
import {
  floorMultiplier,
  isTowerDifficulty,
  towerMaxMultiplier,
  towerMultiplier,
} from '@crazycase/game-tower';

export const dynamic = 'force-dynamic';

interface StartBody {
  sessionId?: unknown;
  betCC?: unknown;
  difficulty?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as StartBody;
  const { sessionId, betCC, difficulty } = body;

  if (typeof sessionId !== 'string' || typeof betCC !== 'string' || !isTowerDifficulty(difficulty)) {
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
    const result = await startRound(sessionId, betBigint, difficulty);
    const maxMultiplier = floorMultiplier(towerMaxMultiplier(difficulty));
    const nextMultiplier = floorMultiplier(towerMultiplier(1, difficulty));
    return NextResponse.json({
      roundId: result.roundId,
      difficulty: result.difficulty,
      rows: result.rows,
      cols: result.cols,
      minesPerRow: result.minesPerRow,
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
