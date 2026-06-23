import { NextResponse } from 'next/server';
import { getCaseBySlug } from '@/lib/case-opening';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  try {
    const cf = await getCaseBySlug(slug);
    if (cf === null) {
      return NextResponse.json({ error: 'case not found' }, { status: 404 });
    }
    return NextResponse.json({
      id: cf.id,
      slug: cf.slug,
      name: cf.name,
      category: cf.category,
      priceCC: cf.priceCC.toString(),
      imageUrl: cf.imageUrl,
      description: cf.description,
      isFeatured: cf.isFeatured,
      openCount: cf.openCount.toString(),
      rarityDistribution: cf.rarityDistribution,
      items: cf.items.map((it) => ({
        skinId: it.skinId,
        weight: it.weight,
        position: it.position,
        probability: it.probability,
        skin: {
          id: it.skin.id,
          externalId: it.skin.externalId,
          name: it.skin.name,
          weapon: it.skin.weapon,
          rarity: it.skin.rarity,
          priceCC: it.skin.priceCC.toString(),
          imageUrl: it.skin.imageUrl,
        },
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
