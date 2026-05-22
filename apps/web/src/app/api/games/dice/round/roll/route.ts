import { NextResponse } from 'next/server';
import { SessionError, rollRound } from '@/lib/dice-session';
import type { DiceDirection } from '@crazycase/game-dice';

export const dynamic = 'force-dynamic';

interface RollBody {
  sessionId?: unknown;
  betCC?: unknown;
  target?: unknown;
  direction?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as RollBody;
  const { sessionId, betCC, target, direction } = body;

  if (
    typeof sessionId !== 'string' ||
    typeof betCC !== 'string' ||
    typeof target !== 'number' ||
    (direction !== 'under' && direction !== 'over')
  ) {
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
    const result = await rollRound(sessionId, betBigint, target, direction as DiceDirection);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SessionError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
