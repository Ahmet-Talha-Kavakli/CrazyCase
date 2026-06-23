import type { Metadata } from 'next';
import { listCases, listRecentDrops } from '@/lib/case-opening';
import { CaseOpeningLobby } from './lobby/lobby';

export const metadata: Metadata = {
  title: 'Kasalar',
  description: 'CS2 skin kasalarını aç. Provably fair, anlık satış, multi-open.',
};

export const dynamic = 'force-dynamic';

export default async function CaseOpeningLobbyPage() {
  const [cases, recentDrops] = await Promise.all([
    listCases(),
    listRecentDrops(30),
  ]);

  // Serialise BigInt for client consumption
  const lobbyCases = cases.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    category: c.category,
    priceCC: c.priceCC.toString(),
    imageUrl: c.imageUrl,
    isFeatured: c.isFeatured,
    isOnSale: c.isOnSale,
    colorTheme: c.colorTheme,
    displayOriginalPriceCC: c.displayOriginalPriceCC?.toString() ?? null,
    openCount: c.openCount.toString(),
    rarityDistribution: c.rarityDistribution,
    topItems: [...c.items]
      .sort((a, b) => (b.skin.priceCC > a.skin.priceCC ? 1 : -1))
      .slice(0, 3)
      .map((it) => ({
        skinId: it.skinId,
        name: it.skin.name,
        rarity: it.skin.rarity,
        imageUrl: it.skin.imageUrl,
        priceCC: it.skin.priceCC.toString(),
      })),
  }));

  return <CaseOpeningLobby cases={lobbyCases} initialRecentDrops={recentDrops} />;
}
