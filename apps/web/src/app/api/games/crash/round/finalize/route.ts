import { NextResponse } from 'next/server';
import { finalizeRound } from '@/lib/crash-session';

export const dynamic = 'force-dynamic';

interface Body {
  sessionId?: unknown;
  roundId?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Body;
  if (typeof body.sessionId !== 'string' || typeof body.roundId !== 'string') {
    return NextResponse.json({ error: 'sessionId and roundId required' }, { status: 400 });
  }
  try {
    const result = finalizeRound(body.sessionId, body.roundId);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
