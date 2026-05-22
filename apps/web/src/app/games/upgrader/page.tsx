import type { Metadata } from 'next';
import { SEED_CASES } from '@crazycase/game-case-opening';
import type { SkinItem } from '@crazycase/core';
import { UpgraderRoom, type SerialisedSkin } from './upgrader-room';

export const metadata: Metadata = {
  title: 'Upgrader',
  description:
    'Skin yükselt — bir skin koy, daha pahalı bir skin için döndür. Provably Fair.',
};

function serialise(skin: SkinItem): SerialisedSkin {
  return {
    id: skin.id,
    name: skin.name,
    weapon: skin.weapon,
    exterior: skin.exterior,
    rarity: skin.rarity,
    priceCC: skin.priceCC.toString(),
    imageUrl: skin.imageUrl,
    ...(skin.statTrak === true ? { statTrak: true } : {}),
    ...(skin.souvenir === true ? { souvenir: true } : {}),
  };
}

export default function UpgraderPage() {
  // Build the full target catalogue once on the server: every distinct skin from
  // every seed case, deduped by id, sorted by price ascending.
  const byId = new Map<string, SerialisedSkin>();
  for (const c of SEED_CASES) {
    for (const item of c.pool) {
      if (!byId.has(item.skin.id)) {
        byId.set(item.skin.id, serialise(item.skin));
      }
    }
  }
  const catalogue: SerialisedSkin[] = [...byId.values()].sort((a, b) => {
    const pa = BigInt(a.priceCC);
    const pb = BigInt(b.priceCC);
    if (pa === pb) return a.name.localeCompare(b.name);
    return pa < pb ? -1 : 1;
  });

  return <UpgraderRoom catalogue={catalogue} />;
}
