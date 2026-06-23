import { NextResponse } from 'next/server';
import { z } from 'zod';
import { rollRound, DiceError } from '@/lib/dice-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    mode: z.enum(['cc', 'skin']),
    betCC: z.string().optional(),
    guess: z.number().int().min(1).max(6),
    sourceInventoryId: z.string().min(1).max(120).optional(),
    clientPlayerId: z.string().min(1).max(64).optional(),
    clientUsername: z.string().min(1).max(40).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'cc') {
      if (!data.betCC) {
        ctx.addIssue({ code: 'custom', message: 'betCC required for cc mode', path: ['betCC'] });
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
        message: 'sourceInventoryId required for skin mode',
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
  const { mode, betCC: betCCStr, guess, sourceInventoryId, clientPlayerId, clientUsername } =
    parsed.data;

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

  let betCC: bigint;
  try {
    betCC = mode === 'cc' ? BigInt(betCCStr as string) : 0n;
  } catch {
    return NextResponse.json({ error: 'betCC invalid' }, { status: 400 });
  }

  try {
    const result = await rollRound({
      userId,
      username,
      isGuest,
      mode,
      betCC,
      guess,
      sourceInventoryId,
    });
    return NextResponse.json({ ok: true, roll: result });
  } catch (err) {
    const status = err instanceof DiceError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
