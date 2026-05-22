import { NextResponse } from 'next/server';
import { startRound } from '@/lib/crash-session';

export const dynamic = 'force-dynamic';

interface Body {
  sessionId?: unknown;
  betCC?: unknown;
  autoCashout?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.sessionId !== 'string') {
    return NextResponse.json({ error: 'sessionId required' }, { status: 400 });
  }
  if (typeof body.betCC !== 'string' && typeof body.betCC !== 'number') {
    return NextResponse.json({ error: 'betCC required (string or number)' }, { status: 400 });
  }
  let betCC: bigint;
  try {
    betCC = BigInt(body.betCC);
  } catch {
    return NextResponse.json({ error: 'betCC not a valid bigint' }, { status: 400 });
  }
  const autoCashout =
    typeof body.autoCashout === 'number' && Number.isFinite(body.autoCashout)
      ? body.autoCashout
      : undefined;

  try {
    const result = await startRound({ sessionId: body.sessionId, betCC, autoCashout });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
