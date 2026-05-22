import { NextResponse } from 'next/server';
import { SEED_CASES } from '@crazycase/game-case-opening';

export const dynamic = 'force-static';

export async function GET() {
  const summary = SEED_CASES.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    priceCC: c.priceCC.toString(),
    imageUrl: c.imageUrl,
    poolSize: c.pool.length,
    topSkin: c.pool.reduce((best, item) =>
      item.skin.priceCC > best.skin.priceCC ? item : best,
    ).skin.name,
  }));
  return NextResponse.json({ cases: summary });
}
