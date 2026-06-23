#!/usr/bin/env node
/**
 * Seeds the cases / case_items / skins tables from @crazycase/game-case-opening
 * SEED_CASES. Idempotent — re-running merges (skins upsert by external_id,
 * cases upsert by slug, case_items wiped + reinserted per case).
 *
 * Maps the package's rarity strings to public.skin_rarity enum, infers
 * skin_category from the weapon name, and uses BIGINT integer-cent semantics.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envText = readFileSync(resolve(__dirname, '..', '.env.local'), 'utf8');
const env = Object.fromEntries(
  envText.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i), l.slice(i + 1)];
  }),
);

const { SEED_CASES } = await import('@crazycase/game-case-opening');

function inferCategory(weapon) {
  const w = (weapon ?? '').toLowerCase();
  if (/knife|karambit|bayonet|daggers|★/.test(w)) return 'knife';
  if (/glove|wraps/.test(w)) return 'gloves';
  if (/awp|ssg|scar-20|g3sg1/.test(w)) return 'sniper';
  if (/ak-47|m4a4|m4a1-s|aug|sg 553|famas|galil/.test(w)) return 'rifle';
  if (/glock|usp|p250|deagle|cz75|fiveseven|tec-9|p2000|r8|dual/.test(w)) return 'pistol';
  if (/mp7|mp9|mp5|p90|bizon|mac-10|ump/.test(w)) return 'smg';
  if (/nova|xm1014|mag-7|sawed-off/.test(w)) return 'shotgun';
  if (/m249|negev/.test(w)) return 'machinegun';
  return 'other';
}

const PRICE_CATEGORY = (cc) => {
  if (cc < 100n) return 'starter';
  if (cc < 500n) return 'budget';
  if (cc < 2500n) return 'popular';
  return 'premium';
};

const conn = env.DIRECT_URL ?? env.DATABASE_URL;
const client = new pg.Client({
  connectionString: conn,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
console.log('connected');

await client.query('BEGIN');
try {
  // ---- 1) skins upsert (collect unique skins from all cases) ----
  const skinMap = new Map(); // external_id -> skin
  for (const c of SEED_CASES) {
    for (const slot of c.pool) {
      if (!skinMap.has(slot.skin.id)) skinMap.set(slot.skin.id, slot.skin);
    }
  }

  let skinRowsInserted = 0;
  const skinIdByExternal = new Map(); // external_id -> uuid
  for (const skin of skinMap.values()) {
    const r = await client.query(
      `insert into public.skins
        (external_id, name, weapon, finish, category, rarity, price_cc, image_url, is_active)
       values ($1, $2, $3, null, $4::public.skin_category, $5::public.skin_rarity, $6, $7, true)
       on conflict (external_id) do update
         set name = excluded.name,
             weapon = excluded.weapon,
             category = excluded.category,
             rarity = excluded.rarity,
             price_cc = excluded.price_cc,
             image_url = excluded.image_url,
             updated_at = now()
       returning id`,
      [
        skin.id,
        skin.name,
        skin.weapon ?? null,
        inferCategory(skin.weapon),
        skin.rarity,
        skin.priceCC.toString(),
        skin.imageUrl ?? null,
      ],
    );
    skinIdByExternal.set(skin.id, r.rows[0].id);
    skinRowsInserted++;
  }
  console.log(`upserted ${skinRowsInserted} skins`);

  // ---- 2) cases upsert + case_items reset ----
  for (const c of SEED_CASES) {
    const category = c.category ?? PRICE_CATEGORY(c.priceCC);
    const isFeatured = c.isFeatured ?? c.priceCC >= 1000n;
    const metadata = {};
    if (c.displayOriginalPriceCC !== undefined) {
      metadata.displayOriginalPriceCC = c.displayOriginalPriceCC.toString();
    }
    if (c.isOnSale === true) metadata.isOnSale = true;
    if (c.colorTheme !== undefined) metadata.colorTheme = c.colorTheme;

    const caseRow = await client.query(
      `insert into public.cases
        (slug, name, category, price_cc, image_url, is_featured, is_active, metadata)
       values ($1, $2, $3::public.case_category, $4, $5, $6, true, $7::jsonb)
       on conflict (slug) do update
         set name = excluded.name,
             category = excluded.category,
             price_cc = excluded.price_cc,
             image_url = excluded.image_url,
             is_featured = excluded.is_featured,
             metadata = excluded.metadata,
             updated_at = now()
       returning id`,
      [c.slug, c.name, category, c.priceCC.toString(), c.imageUrl, isFeatured, JSON.stringify(metadata)],
    );
    const caseId = caseRow.rows[0].id;

    // wipe items and reinsert with explicit position (preserves pool order)
    await client.query('delete from public.case_items where case_id = $1', [caseId]);
    let pos = 0;
    for (const slot of c.pool) {
      const skinId = skinIdByExternal.get(slot.skin.id);
      await client.query(
        `insert into public.case_items (case_id, skin_id, weight, position)
         values ($1, $2, $3, $4)`,
        [caseId, skinId, slot.weight, pos++],
      );
    }
    console.log(`case ${c.slug}: ${c.pool.length} items`);
  }

  await client.query('COMMIT');
  console.log('seed complete');
} catch (err) {
  await client.query('ROLLBACK');
  console.error('seed error:', err.message);
  process.exit(1);
} finally {
  await client.end();
}
