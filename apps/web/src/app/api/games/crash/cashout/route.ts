import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cashoutPlayer, ensureRoomRunning } from '@/lib/crash-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    clientPlayerId: z.string().min(1).max(64).optional(),
    slot: z.number().int().min(0).max(1).optional(),
  })
  .optional();

export async function POST(request: Request) {
  const raw = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(raw);
  const clientPlayerId = parsed.success ? parsed.data?.clientPlayerId : undefined;
  const slot = parsed.success ? parsed.data?.slot ?? 0 : 0;

  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    if (!clientPlayerId) {
      return NextResponse.json(
        { error: 'Unauthorized: Clerk session yok ve clientPlayerId verilmedi' },
        { status: 401 },
      );
    }
    userId = clientPlayerId;
  }

  try {
    await ensureRoomRunning();
    const result = await cashoutPlayer(userId, slot);
    // Propagate the busted_in_flight code with a 200 so the client can
    // distinguish "you lost the race" from a 400 input/auth error. Body
    // still carries `ok: false` and `code: 'busted_in_flight'`.
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
