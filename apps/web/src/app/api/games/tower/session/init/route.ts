import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureSession, rotateSeeds, TowerError } from '@/lib/tower-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  clientPlayerId: z.string().min(1).max(64).optional(),
  clientUsername: z.string().min(1).max(40).optional(),
  clientSeed: z.string().min(4).max(64).optional(),
  rotate: z.boolean().optional(),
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
  const { clientPlayerId, clientUsername, clientSeed, rotate } = parsed.data;
  const force = rotate === true;

  let userId: string;
  let username: string;
  let isGuest = false;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
    username = user.username;
  } catch {
    if (!clientPlayerId || !clientUsername) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    userId = clientPlayerId;
    username = clientUsername;
    isGuest = true;
  }

  try {
    const session = await ensureSession({ userId, username, isGuest });
    if (rotate === true) {
      const rotated = await rotateSeeds(userId, clientSeed, { force });
      return NextResponse.json({ ok: true, session: rotated });
    }
    return NextResponse.json({ ok: true, session });
  } catch (err) {
    const status = err instanceof TowerError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
