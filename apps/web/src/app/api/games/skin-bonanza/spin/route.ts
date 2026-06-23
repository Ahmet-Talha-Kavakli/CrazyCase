import { NextResponse } from 'next/server';
import { z } from 'zod';
import { spinRound, SkinBonanzaError } from '@/lib/skin-bonanza-room';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  sessionId: z.string().min(8),
  betCents: z.number().int().positive(),
  mode: z.enum(['base', 'ante', 'buy']),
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
  try {
    const result = await spinRound(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SkinBonanzaError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : 'Spin failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
