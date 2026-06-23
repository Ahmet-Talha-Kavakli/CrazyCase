import { NextResponse } from 'next/server';
import { pingSpectator } from '@/lib/case-battle-room';

export const dynamic = 'force-dynamic';

/**
 * Watcher heartbeat. Client sends a stable session id (random uuid in
 * sessionStorage) every ~3s; we use it to compute the live spectator count.
 *
 * Auth-free on purpose: lobby links are shareable. Private battles still
 * gate join + add-bot + cancel via Clerk session.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const raw = (await req.json().catch(() => ({}))) as { sessionId?: unknown };
  const sid = typeof raw.sessionId === 'string' && raw.sessionId.length <= 120 && raw.sessionId.length > 0
    ? raw.sessionId
    : null;
  if (sid === null) {
    return NextResponse.json({ error: 'sessionId required' }, { status: 400 });
  }
  const count = pingSpectator(id, sid);
  if (count === null) {
    return NextResponse.json({ error: 'Battle bulunamadı.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, spectatorCount: count });
}
