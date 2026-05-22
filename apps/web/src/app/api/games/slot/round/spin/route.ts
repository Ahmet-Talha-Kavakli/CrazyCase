import { NextResponse } from 'next/server';
import { SessionError, playSpin } from '@/lib/slot-session';

export const dynamic = 'force-dynamic';

interface SpinBody {
  sessionId?: unknown;
  betCC?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as SpinBody;
  const { sessionId, betCC } = body;

  if (typeof sessionId !== 'string') {
    return NextResponse.json({ error: 'Invalid sessionId' }, { status: 400 });
  }
  if (typeof betCC !== 'string') {
    return NextResponse.json({ error: 'betCC must be a stringified integer' }, { status: 400 });
  }

  let betBigint: bigint;
  try {
    betBigint = BigInt(betCC);
  } catch {
    return NextResponse.json({ error: 'betCC must be a stringified integer' }, { status: 400 });
  }

  try {
    const result = await playSpin(sessionId, betBigint);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SessionError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
