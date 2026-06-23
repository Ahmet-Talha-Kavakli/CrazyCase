import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createBattle, serialise } from '@/lib/case-battle-room';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const Body = z.object({
  caseSlugs: z.array(z.string().min(1).max(120)).min(1).max(25),
  format: z.enum(['1v1', '2v2', '1v1v1', '1v1v1v1', '3v3', 'group']),
  mode: z.enum(['classic', 'crazy', 'terminal', 'group']),
  isPrivate: z.boolean().default(false),
});

export async function POST(request: Request) {
  let user;
  try {
    user = await getOrCreateCurrentUser();
  } catch {
    return NextResponse.json({ error: 'Battle kurmak için giriş yap.' }, { status: 401 });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Geçersiz istek.' },
      { status: 400 },
    );
  }

  try {
    const record = await createBattle({
      userId: user.id,
      username: user.username,
      isGuest: false,
      caseSlugs: parsed.data.caseSlugs,
      format: parsed.data.format,
      mode: parsed.data.mode,
      isPrivate: parsed.data.isPrivate,
    });
    return NextResponse.json({ battle: serialise(record) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Battle oluşturulamadı.' },
      { status: 400 },
    );
  }
}
