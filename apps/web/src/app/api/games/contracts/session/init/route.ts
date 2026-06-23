import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureSession, ContractsError } from '@/lib/contracts-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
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
  const { clientPlayerId, clientUsername } = parsed.data;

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
    return NextResponse.json({ ok: true, session, isGuest });
  } catch (err) {
    const status = err instanceof ContractsError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
