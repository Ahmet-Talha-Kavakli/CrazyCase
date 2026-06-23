import { NextResponse } from 'next/server';
import { getBattle } from '@/lib/case-battle-room';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const battle = getBattle(id);
  if (!battle) {
    return NextResponse.json({ error: 'Battle bulunamadı.' }, { status: 404 });
  }
  return NextResponse.json({ battle });
}
