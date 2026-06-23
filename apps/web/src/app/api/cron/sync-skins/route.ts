import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
// Vercel cron jobs have a 300s timeout on Pro and 60s on Hobby. The full
// upsert of ~16k rows runs in ~25s with batches of 500.
export const maxDuration = 300;

const SOURCE_URL =
  'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins_not_grouped.json';

function mapRarity(raw: string | undefined): string {
  switch (raw) {
    case 'rarity_common_weapon': return 'consumer';
    case 'rarity_uncommon_weapon': return 'industrial';
    case 'rarity_rare_weapon': return 'milspec';
    case 'rarity_mythical_weapon': return 'restricted';
    case 'rarity_legendary_weapon': return 'classified';
    case 'rarity_ancient_weapon': return 'covert';
    case 'rarity_ancient': return 'covert';
    case 'rarity_contraband': return 'covert';
    default: return 'milspec';
  }
}

function mapCategory(raw: string | undefined): string {
  const c = String(raw ?? '').toLowerCase();
  if (c.includes('rifle')) return 'rifle';
  if (c.includes('pistol')) return 'pistol';
  if (c.includes('smg')) return 'smg';
  if (c.includes('shotgun')) return 'shotgun';
  if (c.includes('sniper')) return 'sniper';
  if (c.includes('machinegun') || c.includes('machine gun')) return 'lmg';
  if (c.includes('knife') || c.includes('knives')) return 'knife';
  if (c.includes('glove')) return 'glove';
  return 'rifle';
}

interface BymykelSkin {
  id: string;
  market_hash_name?: string;
  name?: string;
  weapon?: { name?: string };
  category?: { name?: string };
  pattern?: { name?: string };
  rarity?: { id?: string; name?: string; color?: string };
  image?: string;
  description?: string;
  stattrak?: boolean;
  souvenir?: boolean;
  collections?: Array<{ name?: string }>;
  wear?: { name?: string };
  min_float?: number;
  max_float?: number;
  paint_index?: string;
}

export async function GET(request: Request) {
  // Vercel cron sets this header — also accept manual triggers via secret.
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  const supabase = getSupabaseAdmin();

  const res = await fetch(SOURCE_URL, { headers: { 'accept': 'application/json' } });
  if (!res.ok) return NextResponse.json({ error: `source ${res.status}` }, { status: 500 });
  const list = (await res.json()) as BymykelSkin[];
  if (!Array.isArray(list)) return NextResponse.json({ error: 'expected array' }, { status: 500 });

  // Preserve existing prices.
  const existingPrice = new Map<string, number>();
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select('external_id, price_cc')
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: `read ${error.message}` }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const r of data) existingPrice.set(r.external_id as string, (r.price_cc as number) ?? 0);
    if (data.length < 1000) break;
    from += 1000;
  }

  const rows = [];
  for (const s of list) {
    const hash = s.market_hash_name ?? s.name;
    if (!hash) continue;
    const iconUrl = s.image
      ? (s.image.startsWith('http') ? s.image : `https://community.akamai.steamstatic.com/economy/image/${s.image}`)
      : null;
    rows.push({
      external_id: s.id,
      name: hash,
      weapon: s.weapon?.name ?? null,
      finish: s.pattern?.name ?? null,
      category: mapCategory(s.category?.name),
      rarity: mapRarity(s.rarity?.id),
      image_url: iconUrl,
      icon_url: iconUrl,
      collection: Array.isArray(s.collections) && s.collections[0]?.name ? s.collections[0].name : null,
      description: s.description ?? null,
      is_stattrak: Boolean(s.stattrak),
      is_souvenir: Boolean(s.souvenir),
      is_tradable: true,
      is_active: true,
      price_cc: existingPrice.get(s.id) || 1,
      metadata: {
        source: 'bymykel',
        rarity_name: s.rarity?.name ?? null,
        rarity_color: s.rarity?.color ?? null,
        category_name: s.category?.name ?? null,
        pattern_name: s.pattern?.name ?? null,
        wear: s.wear?.name ?? null,
        min_float: s.min_float ?? null,
        max_float: s.max_float ?? null,
        paint_index: s.paint_index ?? null,
      },
    });
  }

  const BATCH = 500;
  let upserted = 0;
  let errors = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const { error } = await supabase
      .from('skins')
      .upsert(batch, { onConflict: 'external_id', ignoreDuplicates: false });
    if (error) {
      errors++;
      continue;
    }
    upserted += batch.length;
  }

  return NextResponse.json({
    ok: true,
    source: SOURCE_URL,
    sourceCount: list.length,
    upserted,
    errors,
    elapsedMs: Date.now() - startedAt,
  });
}
