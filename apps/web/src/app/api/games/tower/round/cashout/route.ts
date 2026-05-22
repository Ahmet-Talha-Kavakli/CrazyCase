import { NextResponse } from 'next/server';
import { SessionError, cashout } from '@/lib/tower-session';

export const dynamic = 'force-dynamic';

interface CashoutBody {
  sessionId?: unknown;
  roundId?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as CashoutBody;
  const { sessionId, roundId } = body;

  if (typeof sessionId !== 'string' || typeof roundId !== 'string') {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  try {
    const result = cashout(sessionId, roundId);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SessionError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
