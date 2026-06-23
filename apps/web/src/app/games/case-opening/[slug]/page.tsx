import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCaseBySlug } from '@/lib/case-opening';
import { CaseDetail, type CaseDetailDTO } from './case-detail';

export async function generateMetadata(ctx: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await ctx.params;
  const cf = await getCaseBySlug(slug);
  if (cf === null) return { title: 'Kasa' };
  return {
    title: cf.name,
    description: `${cf.name} kasasını aç. ${cf.items.length} farklı skin, provably fair.`,
  };
}

export const dynamic = 'force-dynamic';

export default async function CaseDetailPage(ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const cf = await getCaseBySlug(slug);
  if (cf === null) notFound();

  const dto: CaseDetailDTO = {
    id: cf.id,
    slug: cf.slug,
    name: cf.name,
    category: cf.category,
    priceCC: cf.priceCC.toString(),
    imageUrl: cf.imageUrl,
    colorTheme: cf.colorTheme,
    description: cf.description,
    openCount: cf.openCount.toString(),
    rarityDistribution: cf.rarityDistribution,
    items: cf.items.map((it) => ({
      skinId: it.skinId,
      weight: it.weight,
      probability: it.probability,
      skin: {
        id: it.skin.id,
        name: it.skin.name,
        weapon: it.skin.weapon,
        rarity: it.skin.rarity,
        priceCC: it.skin.priceCC.toString(),
        imageUrl: it.skin.imageUrl,
      },
    })),
  };

  return <CaseDetail cf={dto} />;
}
