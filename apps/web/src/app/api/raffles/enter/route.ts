import { NextResponse } from 'next/server';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';
import { enterRaffle } from '@/lib/raffles';

export const dynamic = 'force-dynamic';

interface EnterBody {
  raffleId?: string;
  tickets?: number;
  /** Client-provided idempotency key. Recommended: uuid v4 per click. */
  idempotencyKey?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as EnterBody;
    const raffleId = typeof body.raffleId === 'string' ? body.raffleId : null;
    const tickets = Number.isInteger(body.tickets) ? (body.tickets as number) : null;

    if (!raffleId) return NextResponse.json({ error: 'raffleId required' }, { status: 400 });
    if (!tickets || tickets <= 0) {
      return NextResponse.json({ error: 'tickets must be a positive integer' }, { status: 400 });
    }
    if (tickets > 100) {
      return NextResponse.json({ error: 'tickets cannot exceed 100 per request' }, { status: 400 });
    }

    const user = await getOrCreateCurrentUser();

    const result = await enterRaffle({
      raffleId,
      userId: user.id,
      tickets,
      idempotencyKey: body.idempotencyKey ?? `enter:${user.id}:${raffleId}:${Date.now()}`,
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown';
    if (msg.includes('no Clerk session')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (msg.includes('insufficient balance')) {
      return NextResponse.json({ error: 'CC bakiyeniz yetersiz' }, { status: 402 });
    }
    if (msg.includes('per-user ticket cap')) {
      return NextResponse.json({ error: 'Bu çekiliş için bilet limitinize ulaştınız' }, { status: 409 });
    }
    if (msg.includes('entry window is closed')) {
      return NextResponse.json({ error: 'Çekiliş giriş süresi sona erdi' }, { status: 410 });
    }
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
