import { NextResponse } from 'next/server';
import { keepDrop } from '@/lib/case-opening';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export async function POST(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  let userId: string;
  try {
    const user = await getOrCreateCurrentUser();
    userId = user.id;
  } catch {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }
  try {
    const result = await keepDrop(userId, id);
    return NextResponse.json({ inventoryId: result.inventoryId });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Keep failed' },
      { status: 400 },
    );
  }
}
