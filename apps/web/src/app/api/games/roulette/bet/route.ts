import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureRoomRunning, placeBet, snapshot } from '@/lib/roulette-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    color: z.enum(['red', 'black', 'green']),
    mode: z.enum(['cc', 'skin']),
    betCC: z.string().optional(),
    sourceInventoryId: z.string().min(1).max(120).optional(),
    // Dev/guest mode
    clientPlayerId: z.string().min(1).max(64).optional(),
    clientUsername: z.string().min(1).max(40).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'cc') {
      if (!data.betCC) {
        ctx.addIssue({ code: 'custom', message: 'betCC is required for cc mode', path: ['betCC'] });
      } else {
        try { BigInt(data.betCC); } catch {
          ctx.addIssue({ code: 'custom', message: 'betCC must be a valid bigint string', path: ['betCC'] });
        }
      }
    } else if (!data.sourceInventoryId) {
      ctx.addIssue({ code: 'custom', message: 'sourceInventoryId is required for skin mode', path: ['sourceInventoryId'] });
    }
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
  const { color, mode, betCC: betCCStr, sourceInventoryId, clientPlayerId, clientUsername } = parsed.data;

  let userId: string;
  let username: string;
  let isGuest = false;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
    username = user.username;
  } catch {
    if (!clientPlayerId || !clientUsername) {
      return NextResponse.json(
        { error: 'Unauthorized: Clerk session yok ve clientPlayerId/clientUsername verilmedi' },
        { status: 401 },
      );
    }
    userId = clientPlayerId;
    username = clientUsername;
    isGuest = true;
  }

  let betCC: bigint;
  try {
    betCC = mode === 'cc' ? BigInt(betCCStr as string) : 0n;
  } catch {
    return NextResponse.json({ error: 'betCC invalid' }, { status: 400 });
  }

  try {
    await ensureRoomRunning();
    const result = await placeBet({
      userId, username, isGuest,
      color, mode, betCC, sourceInventoryId,
    });
    return NextResponse.json({ ok: true, roundId: result.roundId, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
