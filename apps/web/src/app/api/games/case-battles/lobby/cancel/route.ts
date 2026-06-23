import { NextResponse } from 'next/server';
import { z } from 'zod';
import { cancelBattle } from '@/lib/case-battle-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const Body = z.object({
  battleId: z.string().min(1).max(120),
});

export async function POST(request: Request) {
  let user;
  try {
    user = await getOrCreateCurrentUser();
  } catch {
    return NextResponse.json({ error: 'Giriş yapman gerekli.' }, { status: 401 });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400 });
  }

  try {
    await cancelBattle(parsed.data.battleId, user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'İptal başarısız.' },
      { status: 400 },
    );
  }
}
