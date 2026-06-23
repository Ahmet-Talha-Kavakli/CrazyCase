import { NextResponse } from 'next/server';
import { z } from 'zod';
import { joinBattle, serialise } from '@/lib/case-battle-room';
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
    return NextResponse.json({ error: 'Battle\'a katılmak için giriş yap.' }, { status: 401 });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Geçersiz istek.' }, { status: 400 });
  }

  try {
    const record = await joinBattle({
      battleId: parsed.data.battleId,
      userId: user.id,
      username: user.username,
      isGuest: false,
    });
    return NextResponse.json({ battle: serialise(record) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Katılma başarısız.' },
      { status: 400 },
    );
  }
}
