import { NextResponse } from 'next/server';
import { recentMessages, sendChat } from '@/lib/chat';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(120, Math.max(1, Number(url.searchParams.get('limit') ?? '80')));
  const since = Number(url.searchParams.get('since') ?? '0');
  return NextResponse.json({ messages: recentMessages({ limit, since }) });
}

interface PostBody {
  playerId?: unknown;
  username?: unknown;
  body?: unknown;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as PostBody;
  if (
    typeof body.playerId !== 'string' ||
    typeof body.username !== 'string' ||
    typeof body.body !== 'string'
  ) {
    return NextResponse.json({ error: 'playerId, username, body required' }, { status: 400 });
  }
  try {
    const message = sendChat({ playerId: body.playerId, username: body.username, body: body.body });
    return NextResponse.json({ message });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
