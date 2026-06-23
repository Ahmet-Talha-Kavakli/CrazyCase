import { NextResponse } from 'next/server';
import { getRecentRounds } from '@/lib/contracts-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const fallbackId = url.searchParams.get('clientPlayerId') ?? null;
  const limitRaw = Number(url.searchParams.get('limit') ?? '20');
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(60, Math.floor(limitRaw))) : 20;

  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    if (!fallbackId) return NextResponse.json({ ok: true, rounds: [] });
    userId = fallbackId;
  }

  const rounds = getRecentRounds(userId, limit);
  return NextResponse.json({ ok: true, rounds });
}
