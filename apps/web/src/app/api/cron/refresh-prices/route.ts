import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const SKINPORT_URL = 'https://api.skinport.com/v1/items?app_id=730&currency=USD';
const QUARANTINE_THRESHOLD_CC = 500_000; // $5,000 — see refresh-prices.mjs

interface SkinportItem {
  market_hash_name: string;
  suggested_price?: number | null;
  median_price?: number | null;
  min_price?: number | null;
}

function pickPriceUSD(item: SkinportItem): number | null {
  const median = item.median_price;
  if (median != null && median > 0) return median;
  const suggested = item.suggested_price;
  if (suggested != null && suggested > 0) return suggested;
  return item.min_price ?? null;
}

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  const supabase = getSupabaseAdmin();

  const res = await fetch(SKINPORT_URL, { headers: { 'Accept-Encoding': 'br' } });
  if (!res.ok) return NextResponse.json({ error: `skinport ${res.status}` }, { status: 500 });
  const list = (await res.json()) as SkinportItem[];
  if (!Array.isArray(list)) return NextResponse.json({ error: 'expected array' }, { status: 500 });

  const priceMap = new Map<string, number>();
  for (const item of list) {
    const usd = pickPriceUSD(item);
    if (usd == null || usd <= 0) continue;
    priceMap.set(item.market_hash_name, Math.max(1, Math.round(usd * 100)));
  }

  // Page through skins.
  const dbRows: Array<{ id: string; name: string; price_cc: number }> = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select('id, name, price_cc')
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: `read ${error.message}` }, { status: 500 });
    if (!data || data.length === 0) break;
    for (const r of data) dbRows.push({ id: r.id as string, name: r.name as string, price_cc: (r.price_cc as number) ?? 0 });
    if (data.length < 1000) break;
    from += 1000;
  }

  interface UpdateRow {
    id: string;
    price_cc: number;
    is_tradable?: boolean;
    is_active?: boolean;
  }
  const updates: UpdateRow[] = [];
  let quarantined = 0;
  const PLACEHOLDER_THRESHOLD_CC = 2; // sync-skins seeds new rows with price_cc=1
  for (const row of dbRows) {
    const newPrice = priceMap.get(row.name);
    if (newPrice == null) {
      // No SkinPort listing. If the row is an outlier seed OR a 1-cent
      // placeholder, take it out of circulation so the UI never shows it.
      if (row.price_cc > QUARANTINE_THRESHOLD_CC || row.price_cc <= PLACEHOLDER_THRESHOLD_CC) {
        updates.push({ id: row.id, price_cc: 1, is_tradable: false, is_active: false });
        quarantined++;
      }
      continue;
    }
    if (newPrice === row.price_cc) continue;
    updates.push({ id: row.id, price_cc: newPrice, is_tradable: true, is_active: true });
  }

  // Concurrent per-row updates (Supabase can't bulk-update varying values).
  const CONCURRENCY = 24;
  let done = 0;
  let failed = 0;
  async function runOne(u: UpdateRow) {
    const patch: Record<string, unknown> = { price_cc: u.price_cc, updated_at: new Date().toISOString() };
    if (u.is_tradable !== undefined) patch.is_tradable = u.is_tradable;
    if (u.is_active !== undefined) patch.is_active = u.is_active;
    const { error } = await supabase.from('skins').update(patch).eq('id', u.id);
    if (error) failed++;
    done++;
  }
  let cursor = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= updates.length) return;
      await runOne(updates[idx]!);
    }
  });
  await Promise.all(workers);

  return NextResponse.json({
    ok: true,
    source: SKINPORT_URL,
    sourceCount: list.length,
    candidates: updates.length,
    updated: done - failed,
    failed,
    quarantined,
    elapsedMs: Date.now() - startedAt,
  });
}
