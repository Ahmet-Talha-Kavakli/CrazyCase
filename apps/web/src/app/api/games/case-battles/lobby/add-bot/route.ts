import { NextResponse } from 'next/server';
import { z } from 'zod';
import { addBot, serialise } from '@/lib/case-battle-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const Body = z.object({
  battleId: z.string().min(1).max(120),
  preferredName: z.string().min(1).max(40).optional(),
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
    const record = addBot({
      battleId: parsed.data.battleId,
      callerUserId: user.id,
      preferredName: parsed.data.preferredName,
    });
    return NextResponse.json({ battle: serialise(record) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Bot eklenemedi.' },
      { status: 400 },
    );
  }
}
