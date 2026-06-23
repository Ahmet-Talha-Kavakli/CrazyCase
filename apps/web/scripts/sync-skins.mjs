#!/usr/bin/env node
// Sync the full CS2 skin catalogue from ByMykeL/CSGO-API into public.skins.
//
// Strategy:
//   1. Pull skins_not_grouped.json from raw.githubusercontent.com — this is
//      the canonical wear-specific skin list (~16k items, includes all
//      knives + gloves + StatTrak™ variants but de-duplicated by wear).
//   2. Map each item to our skins schema. Preserve existing rows by upserting
//      on `external_id` (= ByMykeL `id`). Price comes from a separate refresh
//      job — we keep the previous price if the row already exists, otherwise
//      seed with 0 (priced items will be picked up by the price job).
//   3. Run in batches of 500 to stay under Supabase request limits.
//
// Run: node scripts/sync-skins.mjs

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

const URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
if (!URL || !KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

// pnpm pulls package paths off the workspace root.
const PNPM_BASE = path.resolve(ROOT, '..', '..', 'node_modules', '.pnpm');
const { createClient } = await import(
  path.join(PNPM_BASE, '@supabase+supabase-js@2.106.1', 'node_modules', '@supabase', 'supabase-js', 'dist', 'index.cjs')
);
const supabase = createClient(URL, KEY);

const SOURCE_URL =
  'https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins_not_grouped.json';

// Map ByMykeL rarity id to our enum.
function mapRarity(raw) {
  switch (raw) {
    case 'rarity_common_weapon': return 'consumer';
    case 'rarity_uncommon_weapon': return 'industrial';
    case 'rarity_rare_weapon': return 'milspec';
    case 'rarity_mythical_weapon': return 'restricted';
    case 'rarity_legendary_weapon': return 'classified';
    case 'rarity_ancient_weapon': return 'covert';
    case 'rarity_ancient': return 'covert'; // gloves use this
    case 'rarity_contraband': return 'covert';
    default: return 'milspec';
  }
}

// Map ByMykeL category name to our lowercase enum (rifle / pistol / smg /
// shotgun / sniper / lmg / knife / glove). Falls back to 'rifle' for
// unknowns — DB column is NOT NULL.
function mapCategory(raw) {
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

function fetchJson(url) {
  return fetch(url, { headers: { 'accept': 'application/json', 'user-agent': 'CrazyCase/1.0' } })
    .then((r) => {
      if (!r.ok) throw new Error(`${url} -> ${r.status}`);
      return r.json();
    });
}

async function main() {
  console.log(`Fetching skin list from ByMykeL/CSGO-API…`);
  const list = await fetchJson(SOURCE_URL);
  if (!Array.isArray(list)) throw new Error('expected array');
  console.log(`  got ${list.length} wear-specific skins`);

  // Pull existing (external_id -> price_cc) so we don't clobber prices the
  // price-refresh job has populated. New rows get 0 (the price job picks
  // them up later).
  console.log(`Reading existing prices…`);
  const existingPrice = new Map();
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from('skins')
      .select('external_id, price_cc')
      .range(from, from + 999);
    if (error) throw new Error(`existing read: ${error.message}`);
    if (!data || data.length === 0) break;
    for (const r of data) existingPrice.set(r.external_id, r.price_cc ?? 0);
    if (data.length < 1000) break;
    from += 1000;
  }
  console.log(`  ${existingPrice.size} existing rows indexed`);

  // Build the upsert rows. We do NOT touch price_cc — that's owned by the
  // price-refresh job. Use coalesce-by-leaving-out: skip price_cc in the
  // insert payload so the column default (0) sticks for new rows, and on
  // conflict we only update the metadata columns.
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
      // Preserve existing price; new rows seed at 1 (cent placeholder) so
      // the CHECK (price_cc > 0) constraint passes. Real price arrives via
      // the price-refresh job.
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

  console.log(`Upserting ${rows.length} rows in batches of 500…`);
  const BATCH = 500;
  let done = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const { error } = await supabase
      .from('skins')
      .upsert(batch, { onConflict: 'external_id', ignoreDuplicates: false });
    if (error) {
      console.error(`batch ${i}: ${error.message}`);
      // First batch failure is fatal — schema mismatch.
      if (i === 0) process.exit(1);
      continue;
    }
    done += batch.length;
    process.stdout.write(`\r  ${done}/${rows.length}`);
  }
  process.stdout.write('\n');

  const { count } = await supabase
    .from('skins')
    .select('*', { count: 'exact', head: true })
    .eq('is_active', true);
  console.log(`\nDone. ${count} active skins in DB.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
