import { NextResponse } from 'next/server';
import { z } from 'zod';
import { startRound, ContractsError } from '@/lib/contracts-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z
  .object({
    mode: z.enum(['cc', 'skin']),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    betCC: z.string().optional(),
    inventoryIds: z.array(z.string()).max(10).optional(),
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
    } else if (!data.inventoryIds || data.inventoryIds.length < 3) {
      ctx.addIssue({
        code: 'custom',
        message: 'At least 3 inventory items required for skin mode',
        path: ['inventoryIds'],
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
  const { mode, difficulty, betCC: betCCStr, inventoryIds, clientPlayerId, clientUsername } =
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

  let betCC: bigint | undefined;
  if (mode === 'cc') {
    try {
      betCC = BigInt(betCCStr as string);
    } catch {
      return NextResponse.json({ error: 'betCC invalid' }, { status: 400 });
    }
  }

  try {
    const result = await startRound({
      userId,
      username,
      isGuest,
      mode,
      difficulty,
      betCC,
      inventoryIds,
    });
    return NextResponse.json({ ok: true, round: result });
  } catch (err) {
    const status = err instanceof ContractsError ? 400 : 500;
    const msg = err instanceof Error ? err.message : 'Unknown error';
    const stack = err instanceof Error && err.stack ? err.stack.split('\n').slice(0, 6).join('\n') : '';
    console.error(`[contracts/round/start] ${status}: ${msg}\n${stack}`);
    return NextResponse.json(
      { error: msg },
      { status },
    );
  }
}
