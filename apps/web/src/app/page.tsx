import { listCases } from '@/lib/case-opening';
import { HomeView } from './home-view';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  // Preload server-side so first paint is content-rich.
  const cases = await listCases();

  const withTop = cases.map((c) => {
    const top = c.items
      .slice()
      .sort((a, b) => (a.skin.priceCC > b.skin.priceCC ? -1 : 1))[0]?.skin ?? null;
    return {
      id: c.id,
      slug: c.slug,
      name: c.name,
      priceCC: c.priceCC.toString(),
      imageUrl: c.imageUrl,
      colorTheme: c.colorTheme,
      isOnSale: c.isOnSale,
      isFeatured: c.isFeatured,
      openCount: c.openCount.toString(),
      topItem: top
        ? { name: top.name, imageUrl: top.imageUrl, rarity: top.rarity }
        : null,
    };
  });

  const featured = withTop.filter((c) => c.isFeatured || c.isOnSale).slice(0, 6);
  const hottest = [...withTop]
    .sort((a, b) => Number(BigInt(b.openCount) - BigInt(a.openCount)))
    .slice(0, 12);
  const allCases = withTop.slice(0, 12);

  return <HomeView featured={featured} hottest={hottest} allCases={allCases} />;
}
