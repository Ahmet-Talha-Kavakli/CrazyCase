import { NextResponse } from 'next/server';
import { z } from 'zod';
import { spinRound, UpgraderError } from '@/lib/upgrader-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  sourceInventoryId: z.string().min(1).max(120),
  targetSkinId: z.string().min(1).max(120),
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
  const { sourceInventoryId, targetSkinId } = parsed.data;

  let userId: string;
  let username: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
    username = user.username;
  } catch {
    return NextResponse.json({ error: 'Skin upgrade için giriş yapmalısın' }, { status: 401 });
  }

  try {
    const result = await spinRound({
      userId,
      username,
      isGuest: false,
      sourceInventoryId,
      targetSkinId,
    });
    return NextResponse.json({ ok: true, spin: result });
  } catch (err) {
    const status = err instanceof UpgraderError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
