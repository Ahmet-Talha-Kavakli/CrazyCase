import type { Metadata } from 'next';
import { SEED_CASES } from '@crazycase/game-case-opening';
import type { SkinItem, SkinRarity } from '@crazycase/core';
import { ContractsRoom, type SerialisedSkin } from './contracts-room';

export const metadata: Metadata = {
  title: 'Contracts · Trade-Up',
  description:
    '10 aynı nadirlikteki skini birleştir, bir üst seviye drop kazan. Provably Fair.',
};

const RARITY_CHAIN: readonly SkinRarity[] = [
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
];

function serialiseSkin(skin: SkinItem): SerialisedSkin {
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

function buildPools(): Record<SkinRarity, SerialisedSkin[]> {
  const buckets: Record<SkinRarity, Map<string, SkinItem>> = {
    consumer: new Map(),
    industrial: new Map(),
    milspec: new Map(),
    restricted: new Map(),
    classified: new Map(),
    covert: new Map(),
    contraband: new Map(),
  };
  for (const c of SEED_CASES) {
    for (const entry of c.pool) {
      const bucket = buckets[entry.skin.rarity];
      if (!bucket.has(entry.skin.id)) bucket.set(entry.skin.id, entry.skin);
    }
  }
  const out: Record<SkinRarity, SerialisedSkin[]> = {
    consumer: [],
    industrial: [],
    milspec: [],
    restricted: [],
    classified: [],
    covert: [],
    contraband: [],
  };
  for (const r of RARITY_CHAIN) {
    out[r] = Array.from(buckets[r].values()).map(serialiseSkin);
  }
  return out;
}

export default function ContractsPage() {
  const poolsByRarity = buildPools();
  return <ContractsRoom poolsByRarity={poolsByRarity} />;
}
