import { NextResponse } from 'next/server';
import { listCases } from '@/lib/case-opening';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cases = await listCases();
    return NextResponse.json({
      cases: cases.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        category: c.category,
        priceCC: c.priceCC.toString(),
        imageUrl: c.imageUrl,
        description: c.description,
        isFeatured: c.isFeatured,
        isOnSale: c.isOnSale,
        displayOriginalPriceCC: c.displayOriginalPriceCC?.toString() ?? null,
        openCount: c.openCount.toString(),
        rarityDistribution: c.rarityDistribution,
        // Items omitted from list view for payload size — fetched via /api/cases/[slug].
        // But include top 3 by price so cards can preview the best drops.
        topItems: [...c.items]
          .sort((a, b) => (b.skin.priceCC > a.skin.priceCC ? 1 : -1))
          .slice(0, 3)
          .map((it) => ({
            skinId: it.skinId,
            name: it.skin.name,
            rarity: it.skin.rarity,
            imageUrl: it.skin.imageUrl,
            priceCC: it.skin.priceCC.toString(),
            probability: it.probability,
          })),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
