#!/usr/bin/env node
// Refresh all skin prices from SkinPort's public items API.
// Single request returns ~24k market_hash_name -> price entries.
// No API key, no rate limit per request, just 5 req/min ceiling (we make 1).
//
// We pick `suggested_price` as the canonical value when present (SkinPort's
// own price index — most stable), falling back to `median_price` and then
// `min_price`. Result is converted to cents (CC) and upserted into the
// `skins` table by `name = market_hash_name`.
//
// Run: node scripts/refresh-prices.mjs

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function loadEnv() {
  const envPath = path.join(ROOT, '.env.local');
  if (!existsSync(envPath)) return;
  const text = await readFile(envPath, 'utf8');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (!process.env[k]) process.env[k] = v;
  }
}
await loadEnv();

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!URL || !KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const PNPM_BASE = path.resolve(ROOT, '..', '..', 'node_modules', '.pnpm');
const { createClient } = await import(
  path.join(PNPM_BASE, '@supabase+supabase-js@2.106.1', 'node_modules', '@supabase', 'supabase-js', 'dist', 'index.cjs')
);
const supabase = createClient(URL, KEY);

const SKINPORT_URL = 'https://api.skinport.com/v1/items?app_id=730&currency=USD';

// Prefer median (statistically robust) over suggested (which can pick up
// pattern-specific outliers like rare Doppler phases priced at $13M). If
// the median is missing or zero, fall back to suggested, then min.
function pickPriceUSD(item) {
  const median = item.median_price;
  if (median != null && median > 0) return median;
  const suggested = item.suggested_price;
  if (suggested != null && suggested > 0) return suggested;
  return item.min_price ?? null;
}

async function main() {
  console.log('Fetching prices from SkinPort…');
  const r = await fetch(SKINPORT_URL, { headers: { 'Accept-Encoding': 'br' } });
  if (!r.ok) throw new Error(`SkinPort ${r.status}`);
  const list = await r.json();
  if (!Array.isArray(list)) throw new Error('expected array');
  console.log(`  got ${list.length} price entries`);

  // Build the priceMap. Use cents (CC) and prefer the suggested value.
  const priceMap = new Map();
  for (const item of list) {
    const usd = pickPriceUSD(item);
    if (usd == null || usd <= 0) continue;
    const cents = Math.max(1, Math.round(usd * 100));
    priceMap.set(item.market_hash_name, cents);
  }
  console.log(`  ${priceMap.size} usable prices`);

  // Pull every skin row in pages, build (id, name) tuples.
  console.log('Reading skins…');
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select('id, name, price_cc')
      .range(from, from + 999);
    if (error) throw new Error(`read: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }
  console.log(`  ${rows.length} skins in DB`);

  // Match by name → market_hash_name. SkinPort returns the canonical
  // wear-bracketed hash, our `name` column already stores that exact
  // string (we set it from ByMykeL's market_hash_name during sync).
  //
  // Three groups:
  //   1. price_cc differs from SkinPort → update price
  //   2. SkinPort has no listing AND existing price > $5k → quarantine
  //      (these are extreme-pattern hash names that aren't actually
  //      tradeable on the open market; their seeded prices are wrong)
  //   3. Already correct → skip
  const QUARANTINE_THRESHOLD_CC = 500_000; // $5,000
  const PLACEHOLDER_THRESHOLD_CC = 2; // 1 cent — set by sync-skins for skins SkinPort hasn't yet priced
  const updates = [];
  let quarantined = 0;
  for (const row of rows) {
    const newPrice = priceMap.get(row.name);
    if (newPrice == null) {
      // No SkinPort listing. If the row is either an absurd outlier OR a
      // 1-cent placeholder, take it out of circulation. Without this, the
      // UI ends up showing $0.01 skins or $13M skins that have no real
      // market liquidity.
      if (row.price_cc > QUARANTINE_THRESHOLD_CC || row.price_cc <= PLACEHOLDER_THRESHOLD_CC) {
        updates.push({ id: row.id, price_cc: 1, is_tradable: false, is_active: false });
        quarantined++;
      }
      continue;
    }
    if (newPrice === row.price_cc) continue;
    updates.push({ id: row.id, price_cc: newPrice, is_tradable: true, is_active: true });
  }
  console.log(`  ${updates.length} rows need an update (${quarantined} quarantined as untradeable)`);

  // Batch UPDATE via individual statements. Supabase's REST layer can't do
  // bulk updates by varying value — only bulk inserts/upserts that send
  // the full row. We fire up to 24 in parallel and chunk by 200 per wave.
  const CONCURRENCY = 24;
  let done = 0;
  let failed = 0;
  async function runOne(u) {
    const patch = { price_cc: u.price_cc, updated_at: new Date().toISOString() };
    if (u.is_tradable !== undefined) patch.is_tradable = u.is_tradable;
    if (u.is_active !== undefined) patch.is_active = u.is_active;
    const { error } = await supabase
      .from('skins')
      .update(patch)
      .eq('id', u.id);
    if (error) failed++;
    done++;
    if (done % 200 === 0 || done === updates.length) {
      process.stdout.write(`\r  ${done}/${updates.length}${failed ? ` (${failed} failed)` : ''}`);
    }
  }
  // Simple p-limit: keep CONCURRENCY workers draining the queue.
  let cursor = 0;
  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= updates.length) return;
      await runOne(updates[idx]);
    }
  });
  await Promise.all(workers);
  process.stdout.write('\n');
  console.log(`Done. ${done - failed} updated, ${failed} failed.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
