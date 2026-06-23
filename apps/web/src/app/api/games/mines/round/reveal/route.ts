import { NextResponse } from 'next/server';
import { z } from 'zod';
import { revealTile, MinesError } from '@/lib/mines-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  roundId: z.string().min(1).max(128),
  tileIndex: z.number().int().min(0).max(48),
  clientPlayerId: z.string().min(1).max(64).optional(),
  clientUsername: z.string().min(1).max(40).optional(),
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
  const { roundId, tileIndex, clientPlayerId } = parsed.data;

  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    if (!clientPlayerId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    userId = clientPlayerId;
  }

  try {
    const result = await revealTile({ userId, roundId, tileIndex });
    return NextResponse.json({ ok: true, reveal: result });
  } catch (err) {
    const status = err instanceof MinesError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
