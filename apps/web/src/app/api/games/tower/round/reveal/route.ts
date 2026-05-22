import { NextResponse } from 'next/server';
import { SessionError, revealTile } from '@/lib/tower-session';

export const dynamic = 'force-dynamic';

interface RevealBody {
  sessionId?: unknown;
  roundId?: unknown;
  rowIndex?: unknown;
  columnIndex?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as RevealBody;
  const { sessionId, roundId, rowIndex, columnIndex } = body;

  if (
    typeof sessionId !== 'string' ||
    typeof roundId !== 'string' ||
    typeof rowIndex !== 'number' ||
    typeof columnIndex !== 'number'
  ) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  try {
    const result = revealTile(sessionId, roundId, rowIndex, columnIndex);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SessionError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Unexpected error' }, { status: 500 });
  }
}
