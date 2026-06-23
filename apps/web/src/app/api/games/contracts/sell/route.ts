import { NextResponse } from 'next/server';
import { z } from 'zod';
import { quickSellInventory, ContractsError } from '@/lib/contracts-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  inventoryId: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  const raw = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    return NextResponse.json({ error: 'Sign in to sell' }, { status: 401 });
  }
  try {
    const result = await quickSellInventory(userId, parsed.data.inventoryId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const status = err instanceof ContractsError ? 400 : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status },
    );
  }
}
