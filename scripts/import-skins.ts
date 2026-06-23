/* eslint-disable no-console */
/**
 * CrazyCase — CS2 skin catalog importer.
 *
 * Pulls weapon skins, knives, gloves, and cases from the public Bymykel/CSGO-API
 * dataset, maps them to our `public.skins` enums, derives deterministic V1 seed
 * prices, then upserts the catalog and seeds `public.house_stock` so the payout
 * algorithm has something to draw from on day one.
 *
 * Run:
 *   cd /Users/aysegulcadircioglu/Desktop/CrazyCase
 *   npx tsx scripts/import-skins.ts
 */

import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------
// Env loading (apps/web/.env.local)
// ---------------------------------------------------------------------------
const ENV_PATH = resolve(
  "/Users/aysegulcadircioglu/Desktop/CrazyCase/apps/web/.env.local",
);

function loadEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const raw = readFileSync(path, "utf8");
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = loadEnvFile(ENV_PATH);
const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? fileEnv.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? fileEnv.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local",
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// ---------------------------------------------------------------------------
// Source endpoints (raw GitHub — the bymykel.github.io alias is unreliable)
// ---------------------------------------------------------------------------
const SKINS_URL =
  "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/skins.json";
const CRATES_URL =
  "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/crates.json";

// ---------------------------------------------------------------------------
// Enums (mirror SQL)
// ---------------------------------------------------------------------------
type SkinRarity =
  | "consumer"
  | "industrial"
  | "milspec"
  | "restricted"
  | "classified"
  | "covert"
  | "contraband"
  | "extraordinary";

type SkinCategory =
  | "pistol"
  | "smg"
  | "rifle"
  | "sniper"
  | "shotgun"
  | "machinegun"
  | "knife"
  | "gloves"
  | "sticker"
  | "agent"
  | "graffiti"
  | "patch"
  | "music_kit"
  | "case"
  | "capsule"
  | "other";

// ---------------------------------------------------------------------------
// Source shapes (loose — we only touch what we need)
// ---------------------------------------------------------------------------
interface BymykelNamed {
  id?: string;
  name?: string;
}

interface BymykelSkin {
  id: string;
  name: string;
  description?: string | null;
  weapon?: BymykelNamed | null;
  category?: BymykelNamed | null;
  pattern?: BymykelNamed | null;
  rarity?: { id?: string; name?: string; color?: string } | null;
  stattrak?: boolean;
  souvenir?: boolean;
  image?: string | null;
  collections?: BymykelNamed[];
}

interface BymykelCrate {
  id: string;
  name: string;
  description?: string | null;
  type?: string | null;
  rarity?: { name?: string } | null;
  image?: string | null;
  market_hash_name?: string | null;
}

// ---------------------------------------------------------------------------
// Mapping helpers
// ---------------------------------------------------------------------------
const SNIPER_WEAPONS = new Set(["AWP", "SSG 08", "SCAR-20", "G3SG1"]);
const SHOTGUNS = new Set(["XM1014", "Sawed-Off", "Nova", "MAG-7"]);
const MACHINEGUNS = new Set(["Negev", "M249"]);

function mapWeaponCategory(
  catName: string | undefined,
  weaponName: string | undefined,
): SkinCategory | null {
  if (!catName) return null;
  switch (catName) {
    case "Pistols":
      return "pistol";
    case "SMGs":
      return "smg";
    case "Rifles":
      if (weaponName && SNIPER_WEAPONS.has(weaponName)) return "sniper";
      return "rifle";
    case "Heavy":
      if (weaponName && MACHINEGUNS.has(weaponName)) return "machinegun";
      if (weaponName && SHOTGUNS.has(weaponName)) return "shotgun";
      return "machinegun";
    case "Knives":
      return "knife";
    case "Gloves":
      return "gloves";
    case "Equipment":
      return null; // skip zeus / etc
    default:
      return null;
  }
}

function mapRarity(rarityName: string | undefined): SkinRarity | null {
  if (!rarityName) return null;
  switch (rarityName) {
    case "Consumer Grade":
      return "consumer";
    case "Industrial Grade":
      return "industrial";
    case "Mil-Spec Grade":
      return "milspec";
    case "Restricted":
      return "restricted";
    case "Classified":
      return "classified";
    case "Covert":
      return "covert";
    case "Contraband":
      return "contraband";
    case "Extraordinary":
    case "Master":
      return "extraordinary";
    default:
      return null;
  }
}

// Deterministic 32-bit hash from external_id.
function hash32(externalId: string): number {
  return Number.parseInt(
    createHash("sha256").update(externalId).digest("hex").slice(0, 8),
    16,
  );
}

interface PriceInput {
  externalId: string;
  category: SkinCategory;
  rarity: SkinRarity;
  isStattrak: boolean;
  isSouvenir: boolean;
}

// price_cc — bigint integer where 100 CC = $1.
function computePriceCc({
  externalId,
  category,
  rarity,
  isStattrak,
  isSouvenir,
}: PriceInput): number {
  const h = hash32(externalId);

  // Knives & gloves: always covert-tier minimum; rare ones jump to contraband range.
  let effective: SkinRarity = rarity;
  if (category === "knife" || category === "gloves") {
    // ~12% chance to land in contraband band, otherwise covert band.
    effective = h % 100 < 12 ? "contraband" : "covert";
  }

  let base = 100;
  let mod = 800;
  switch (effective) {
    case "consumer":
      base = 5;
      mod = 30;
      break;
    case "industrial":
      base = 30;
      mod = 200;
      break;
    case "milspec":
      base = 100;
      mod = 800;
      break;
    case "restricted":
      base = 500;
      mod = 3000;
      break;
    case "classified":
      base = 2000;
      mod = 15000;
      break;
    case "covert":
      base = 8000;
      mod = 80000;
      break;
    case "contraband":
      base = 50000;
      mod = 500000;
      break;
    case "extraordinary":
      // Bare-name "extraordinary" without category override → covert tier.
      base = 8000;
      mod = 80000;
      break;
  }

  let price = base + (h % mod);
  if (isStattrak) price = Math.round(price * 1.4);
  if (isSouvenir) price = Math.round(price * 1.8);
  return Math.max(1, price);
}

// ---------------------------------------------------------------------------
// Fetchers
// ---------------------------------------------------------------------------
async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { "user-agent": "crazycase-importer/1.0" },
  });
  if (!res.ok) {
    throw new Error(`fetch ${url} → ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Build catalog rows
// ---------------------------------------------------------------------------
interface SkinRow {
  external_id: string;
  name: string;
  weapon: string | null;
  finish: string | null;
  category: SkinCategory;
  rarity: SkinRarity;
  is_stattrak: boolean;
  is_souvenir: boolean;
  price_cc: number;
  image_url: string | null;
  icon_url: string | null;
  collection: string | null;
  description: string | null;
  metadata: Record<string, unknown>;
}

function buildSkinRows(raw: BymykelSkin[]): SkinRow[] {
  const out: SkinRow[] = [];
  for (const s of raw) {
    if (!s?.id || !s?.name) continue;
    const category = mapWeaponCategory(s.category?.name, s.weapon?.name);
    if (!category) continue;
    const rarity = mapRarity(s.rarity?.name);
    if (!rarity) continue;

    const nameLower = s.name.toLowerCase();
    const isStattrak = Boolean(s.stattrak) || nameLower.includes("stattrak");
    const isSouvenir = Boolean(s.souvenir) || nameLower.includes("souvenir");

    const price_cc = computePriceCc({
      externalId: s.id,
      category,
      rarity,
      isStattrak,
      isSouvenir,
    });

    out.push({
      external_id: s.id,
      name: s.name,
      weapon: s.weapon?.name ?? null,
      finish: s.pattern?.name ?? null,
      category,
      rarity,
      is_stattrak: isStattrak,
      is_souvenir: isSouvenir,
      price_cc,
      image_url: s.image ?? null,
      icon_url: s.image ?? null,
      collection: s.collections?.[0]?.name ?? null,
      description: s.description ?? null,
      metadata: {
        source: "bymykel",
        rarity_name: s.rarity?.name,
        rarity_color: s.rarity?.color,
        category_name: s.category?.name,
      },
    });
  }
  return out;
}

function buildCrateRows(raw: BymykelCrate[]): SkinRow[] {
  const out: SkinRow[] = [];
  for (const c of raw) {
    if (!c?.id || !c?.name) continue;

    // Skip stickers/agents/graffiti/music kits/patches per spec.
    const type = c.type ?? "";
    if (type && /sticker|autograph|graffiti|music|patch|pins/i.test(type)) {
      continue;
    }
    // Keep "Case" + "Souvenir" (souvenir packages are still openable items).
    // Also keep null-type "Gift Package" style? Skip those — too niche.
    if (!type) continue;

    // All crates priced as restricted-tier (cases are typically $0.20 - $30
    // on Steam market, our restricted band ~$5-35 is close enough for V1).
    // Souvenir packages tend to be much pricier, treat as classified.
    const rarity: SkinRarity = /souvenir/i.test(type) ? "classified" : "restricted";

    const isSouvenir = /souvenir/i.test(type);
    const price_cc = computePriceCc({
      externalId: c.id,
      category: "case",
      rarity,
      isStattrak: false,
      isSouvenir,
    });

    out.push({
      external_id: c.id,
      name: c.name,
      weapon: null,
      finish: null,
      category: "case",
      rarity,
      is_stattrak: false,
      is_souvenir: isSouvenir,
      price_cc,
      image_url: c.image ?? null,
      icon_url: c.image ?? null,
      collection: null,
      description: c.description ?? null,
      metadata: {
        source: "bymykel",
        crate_type: type,
        market_hash_name: c.market_hash_name,
      },
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Upsert helpers
// ---------------------------------------------------------------------------
async function upsertSkinsInBatches(rows: SkinRow[], batchSize = 500) {
  let written = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const slice = rows.slice(i, i + batchSize);
    const { error } = await supabase
      .from("skins")
      .upsert(slice, { onConflict: "external_id" });
    if (error) {
      console.error(
        `  ! upsert failed at batch ${i / batchSize + 1}: ${error.message}`,
      );
      throw error;
    }
    written += slice.length;
    console.log(`  upserted ${written}/${rows.length}`);
  }
  return written;
}

interface SkinIdRow {
  id: string;
  external_id: string;
  price_cc: number;
}

async function fetchSkinIds(externalIds: string[]): Promise<SkinIdRow[]> {
  const out: SkinIdRow[] = [];
  const chunk = 500;
  for (let i = 0; i < externalIds.length; i += chunk) {
    const slice = externalIds.slice(i, i + chunk);
    const { data, error } = await supabase
      .from("skins")
      .select("id, external_id, price_cc")
      .in("external_id", slice);
    if (error) throw error;
    if (data) out.push(...(data as SkinIdRow[]));
  }
  return out;
}

interface HouseStockRow {
  skin_id: string;
  current_value_cc: number;
  source: string;
  source_ref: string;
}

function buildHouseStockRows(idRows: SkinIdRow[]): HouseStockRow[] {
  const out: HouseStockRow[] = [];
  for (const row of idRows) {
    let copies: number;
    if (row.price_cc < 50_000) copies = 5;
    else if (row.price_cc < 200_000) copies = 2;
    else copies = 1;

    for (let i = 0; i < copies; i += 1) {
      out.push({
        skin_id: row.id,
        current_value_cc: row.price_cc,
        source: "seed_import",
        source_ref: `seed:${row.external_id}:${i}`,
      });
    }
  }
  return out;
}

async function clearExistingSeedStock() {
  const { error } = await supabase
    .from("house_stock")
    .delete()
    .eq("source", "seed_import");
  if (error) {
    console.error(`  ! failed to clear existing seed stock: ${error.message}`);
    throw error;
  }
}

async function insertHouseStockInBatches(rows: HouseStockRow[], batchSize = 500) {
  let written = 0;
  for (let i = 0; i < rows.length; i += batchSize) {
    const slice = rows.slice(i, i + batchSize);
    const { error } = await supabase.from("house_stock").insert(slice);
    if (error) {
      console.error(
        `  ! house_stock insert failed at batch ${i / batchSize + 1}: ${error.message}`,
      );
      throw error;
    }
    written += slice.length;
    if (written % 2000 === 0 || written === rows.length) {
      console.log(`  house_stock ${written}/${rows.length}`);
    }
  }
  return written;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("→ fetching Bymykel CSGO-API data…");
  const [skinsRaw, cratesRaw] = await Promise.all([
    fetchJson<BymykelSkin[]>(SKINS_URL),
    fetchJson<BymykelCrate[]>(CRATES_URL),
  ]);
  console.log(`  skins source rows : ${skinsRaw.length}`);
  console.log(`  crates source rows: ${cratesRaw.length}`);

  console.log("→ mapping rows…");
  const skinRows = buildSkinRows(skinsRaw);
  const crateRows = buildCrateRows(cratesRaw);
  const allRows = [...skinRows, ...crateRows];

  // dedupe by external_id (safety net)
  const seen = new Map<string, SkinRow>();
  for (const r of allRows) seen.set(r.external_id, r);
  const finalRows = [...seen.values()];

  console.log(`  mapped skins  : ${skinRows.length}`);
  console.log(`  mapped crates : ${crateRows.length}`);
  console.log(`  final unique  : ${finalRows.length}`);

  // distributions
  const byCategory: Record<string, number> = {};
  const byRarity: Record<string, number> = {};
  for (const r of finalRows) {
    byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
    byRarity[r.rarity] = (byRarity[r.rarity] ?? 0) + 1;
  }
  console.log("  by category   :", byCategory);
  console.log("  by rarity     :", byRarity);

  console.log("→ upserting skins…");
  await upsertSkinsInBatches(finalRows, 500);

  console.log("→ resolving skin ids for house_stock seeding…");
  const externalIds = finalRows.map((r) => r.external_id);
  const idRows = await fetchSkinIds(externalIds);
  console.log(`  resolved ${idRows.length} skin rows`);

  console.log("→ clearing existing seed_import house_stock rows…");
  await clearExistingSeedStock();

  console.log("→ building & inserting house_stock…");
  const stockRows = buildHouseStockRows(idRows);
  console.log(`  total house_stock rows to insert: ${stockRows.length}`);
  await insertHouseStockInBatches(stockRows, 500);

  console.log("\n✓ import complete");
  console.log(`  skins upserted : ${finalRows.length}`);
  console.log(`  house_stock    : ${stockRows.length}`);
  console.log("  by category    :", byCategory);
  console.log("  by rarity      :", byRarity);
}

main().catch((err) => {
  console.error("✗ import failed:", err);
  process.exit(1);
});
