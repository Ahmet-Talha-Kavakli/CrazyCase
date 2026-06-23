import type { Metadata } from 'next';
import { listCases } from '@/lib/case-opening';
import { snapshot } from '@/lib/case-battle-room';
import { CaseBattlesLobby, type LobbyCase } from './lobby';

export const metadata: Metadata = {
  title: 'Case Battles',
  description: '1v1, 2v2 ve grup case battles — Classic, Crazy, Terminal, Group modları.',
};

export const dynamic = 'force-dynamic';

export default async function CaseBattlesPage() {
  const [cases, snap] = await Promise.all([listCases(), Promise.resolve(snapshot())]);

  const lobbyCases: LobbyCase[] = cases.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    category: c.category,
    priceCC: c.priceCC.toString(),
    imageUrl: c.imageUrl,
    isFeatured: c.isFeatured,
    isOnSale: c.isOnSale,
    colorTheme: c.colorTheme,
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

  return <CaseBattlesLobby cases={lobbyCases} initialSnapshot={snap} />;
}
