import { NextResponse } from 'next/server';
import { z } from 'zod';
import { revealTile, TowerError } from '@/lib/tower-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  roundId: z.string().min(1).max(128),
  pickIndex: z.number().int().min(0).max(7),
  clientPlayerId: z.string().min(1).max(64).optional(),
});

export async function POST(request: Request) {
  const raw = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
      { status: 400 },
    );
  }
  const { roundId, pickIndex, clientPlayerId } = parsed.data;

  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    if (!clientPlayerId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    userId = clientPlayerId;
  }

  try {
    const result = await revealTile({ userId, roundId, pickIndex });
    return NextResponse.json({ ok: true, reveal: result });
  } catch (err) {
    const status = err instanceof TowerError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
