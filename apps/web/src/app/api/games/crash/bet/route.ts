import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureRoomRunning, placeBet, snapshot } from '@/lib/crash-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    mode: z.enum(['cc', 'skin']),
    betCC: z.string().optional(),
    autoCashout: z.number().min(1.01).max(1000).optional(),
    sourceInventoryId: z.string().min(1).max(120).optional(),
    /** Bet slot 0..2 — kullanıcı round başına 3 bahis koyabilir. Default 0. */
    slot: z.number().int().min(0).max(1).optional(),
    // Dev/guest mode — Clerk session yoksa client-side identity kullan
    clientPlayerId: z.string().min(1).max(64).optional(),
    clientUsername: z.string().min(1).max(40).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'cc') {
      if (!data.betCC) {
        ctx.addIssue({
          code: 'custom',
          message: 'betCC is required for cc mode',
          path: ['betCC'],
        });
      } else {
        try {
          BigInt(data.betCC);
        } catch {
          ctx.addIssue({
            code: 'custom',
            message: 'betCC must be a valid bigint string',
            path: ['betCC'],
          });
        }
      }
    } else if (!data.sourceInventoryId) {
      ctx.addIssue({
        code: 'custom',
        message: 'sourceInventoryId is required for skin mode',
        path: ['sourceInventoryId'],
      });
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
  const { mode, betCC: betCCStr, autoCashout, sourceInventoryId, slot, clientPlayerId, clientUsername } = parsed.data;

  // Auth: önce Clerk dene, yoksa client-supplied identity'ye düş (dev/V1 mock)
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
      userId,
      username,
      isGuest,
      mode,
      betCC,
      autoCashout,
      sourceInventoryId,
      slot,
    });
    return NextResponse.json({ ok: true, roundId: result.roundId, state: snapshot() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 400 },
    );
  }
}
