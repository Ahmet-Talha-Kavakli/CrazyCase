import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureRoomRunning, placeBet, snapshot } from '@/lib/lava-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    mode: z.enum(['cc', 'skin']).default('cc'),
    playerId: z.string().min(1).max(64),
    username: z.string().min(1).max(40),
    betCC: z.union([z.string(), z.number()]).optional(),
    cellIndex: z.number().int(),
    sourceInventoryId: z.string().min(1).max(120).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'cc') {
      if (data.betCC === undefined) {
        ctx.addIssue({ code: 'custom', message: 'betCC required for cc mode', path: ['betCC'] });
      } else {
        try {
          BigInt(data.betCC);
        } catch {
          ctx.addIssue({
            code: 'custom',
            message: 'betCC must be a valid bigint',
            path: ['betCC'],
          });
        }
      }
    } else if (!data.sourceInventoryId) {
      ctx.addIssue({
        code: 'custom',
        message: 'sourceInventoryId required for skin mode',
        path: ['sourceInventoryId'],
      });
    }
  });

export async function POST(request: Request) {
  await ensureRoomRunning();
  const raw = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
      { status: 400 },
    );
  }
  const { mode, betCC: betCCRaw, cellIndex, sourceInventoryId } = parsed.data;

  // For skin mode we resolve the real user via Clerk so the source inventory
  // row is owned by an authoritative user_id. CC mode keeps the guest-friendly
  // identity model the room has always used.
  let userId: string;
  let username: string;
  let isGuest = false;
  if (mode === 'skin') {
    try {
      const user = await getOrCreateCurrentUser();
      userId = user.id;
      username = user.username;
    } catch {
      return NextResponse.json({ error: 'Skin ile bahis için giriş yap.' }, { status: 401 });
    }
  } else {
    userId = parsed.data.playerId;
    username = parsed.data.username;
    isGuest = true;
  }

  let betCC: bigint;
  try {
    betCC = mode === 'cc' && betCCRaw !== undefined ? BigInt(betCCRaw) : 0n;
  } catch {
    return NextResponse.json({ error: 'betCC invalid' }, { status: 400 });
  }

  try {
    const result = await placeBet({
      playerId: userId,
      username,
      isGuest,
      mode,
      betCC,
      cellIndex,
      sourceInventoryId,
    });
    return NextResponse.json({ ...result, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
