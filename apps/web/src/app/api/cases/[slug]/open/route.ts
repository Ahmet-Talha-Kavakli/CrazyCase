import { NextResponse } from 'next/server';
import { z } from 'zod';
import { openCase } from '@/lib/case-opening';
import { getOrCreateCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  count: z.number().int().min(1).max(5).default(1),
  demo: z.boolean().default(false),
  clientSeed: z.string().min(1).max(128).optional(),
});

export async function POST(request: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const raw = await request.json().catch(() => ({}));
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid body' },
      { status: 400 },
    );
  }
  const { count, demo, clientSeed } = parsed.data;

  let userId: string | null = null;
  if (!demo) {
    try {
      const user = await getOrCreateCurrentUser();
      userId = user.id;
    } catch {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 },
      );
    }
  }

  try {
    const result = await openCase({
      caseSlug: slug,
      userId,
      count,
      clientSeed,
      isDemo: demo,
    });

    return NextResponse.json({
      drops: result.drops.map((d) => ({
        dropId: d.dropId,
        batchId: d.batchId,
        batchPosition: d.batchPosition,
        skin: {
          id: d.skin.id,
          name: d.skin.name,
          weapon: d.skin.weapon,
          rarity: d.skin.rarity,
          priceCC: d.skin.priceCC.toString(),
          imageUrl: d.skin.imageUrl,
        },
        valueCC: d.valueCC.toString(),
        status: d.status,
        isDemo: d.isDemo,
        serverSeed: d.serverSeed,
        serverSeedHash: d.serverSeedHash,
        clientSeed: d.clientSeed,
        nonce: d.nonce,
        rngRaw: d.rngRaw,
        reelWinningIndex: d.reelWinningIndex,
        reel: d.reel.map((s) => ({
          id: s.id,
          name: s.name,
          weapon: s.weapon,
          rarity: s.rarity,
          priceCC: s.priceCC.toString(),
          imageUrl: s.imageUrl,
        })),
      })),
      totalChargedCC: result.totalChargedCC.toString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Open failed' },
      { status: 400 },
    );
  }
}
