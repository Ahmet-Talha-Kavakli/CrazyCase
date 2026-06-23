#!/usr/bin/env node
// Upgrader: Curated CS2 skin pool with real images and prices from Steam Community Market.
// Output: src/lib/upgrader-pool.generated.ts
//
// No API key required. Steam's public endpoints:
//   - /market/search/render?appid=730&query=<name>&norender=1  -> icon_url + rarity color
//   - /market/priceoverview?appid=730&currency=1&market_hash_name=<hash>  -> median_price (USD)
//
// Rate limit: ~1 req/sec to be safe.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'src', 'lib', 'upgrader-pool.generated.ts');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Rarity buckets — Valve official color codes.
// rarity tier ascending: 0 = Mil-Spec (blue) ... 5 = Knife/Glove (gold)
const RARITY = {
  milspec:    { tier: 0, label: 'Mil-Spec',   color: '#4b69ff' },
  restricted: { tier: 1, label: 'Restricted', color: '#8847ff' },
  classified: { tier: 2, label: 'Classified', color: '#d32ce6' },
  covert:     { tier: 3, label: 'Covert',     color: '#eb4b4b' },
  knife:      { tier: 4, label: 'Knife',      color: '#caab05' },
  glove:      { tier: 5, label: 'Glove',      color: '#caab05' },
};

/**
 * Curated CS2 skins — 100+ items covering all rarities and weapon classes.
 * Each entry: hash_name (Steam market_hash_name) + expected rarity bucket.
 * Field-Tested wear chosen as the most liquid / most-traded for most items.
 */
const CURATED = [
  // ===== Mil-Spec (blue) — cheap entry inventory =====
  { hash: 'P250 | Sand Dune (Field-Tested)', rarity: 'milspec' },
  { hash: 'Glock-18 | Sand Dune (Field-Tested)', rarity: 'milspec' },
  { hash: 'MAG-7 | Sand Dune (Field-Tested)', rarity: 'milspec' },
  { hash: 'AUG | Storm (Field-Tested)', rarity: 'milspec' },
  { hash: 'SG 553 | Waves Perforated (Field-Tested)', rarity: 'milspec' },
  { hash: 'Negev | Army Sphinx (Field-Tested)', rarity: 'milspec' },
  { hash: 'M249 | Contrast Spray (Field-Tested)', rarity: 'milspec' },
  { hash: 'Tec-9 | Urban DDPAT (Field-Tested)', rarity: 'milspec' },
  { hash: 'CZ75-Auto | Tigris (Field-Tested)', rarity: 'milspec' },
  { hash: 'P90 | Sand Spray (Field-Tested)', rarity: 'milspec' },
  { hash: 'Five-SeveN | Forest Night (Field-Tested)', rarity: 'milspec' },
  { hash: 'Galil AR | Sage Spray (Field-Tested)', rarity: 'milspec' },
  { hash: 'UMP-45 | Mudder (Field-Tested)', rarity: 'milspec' },
  { hash: 'MP9 | Sand Dashed (Field-Tested)', rarity: 'milspec' },
  { hash: 'Nova | Forest Leaves (Field-Tested)', rarity: 'milspec' },
  { hash: 'XM1014 | Blue Steel (Field-Tested)', rarity: 'milspec' },
  { hash: 'SSG 08 | Lichen Dashed (Field-Tested)', rarity: 'milspec' },
  { hash: 'MAC-10 | Indigo (Field-Tested)', rarity: 'milspec' },

  // ===== Restricted (purple) — common mid-tier =====
  { hash: 'AK-47 | Slate (Field-Tested)', rarity: 'restricted' },
  { hash: 'M4A4 | Tooth Fairy (Field-Tested)', rarity: 'restricted' },
  { hash: 'M4A1-S | Basilisk (Field-Tested)', rarity: 'restricted' },
  { hash: 'AWP | Worm God (Field-Tested)', rarity: 'restricted' },
  { hash: 'AWP | Pit Viper (Field-Tested)', rarity: 'restricted' },
  { hash: 'Desert Eagle | Conspiracy (Field-Tested)', rarity: 'restricted' },
  { hash: 'USP-S | Forest Leaves (Field-Tested)', rarity: 'restricted' },
  { hash: 'Glock-18 | Wasteland Rebel (Field-Tested)', rarity: 'restricted' },
  { hash: 'AK-47 | Elite Build (Field-Tested)', rarity: 'restricted' },
  { hash: 'AK-47 | Frontside Misty (Field-Tested)', rarity: 'restricted' },
  { hash: 'M4A4 | Evil Daimyo (Field-Tested)', rarity: 'restricted' },
  { hash: 'AUG | Bengal Tiger (Field-Tested)', rarity: 'restricted' },
  { hash: 'P250 | See Ya Later (Field-Tested)', rarity: 'restricted' },
  { hash: 'P90 | Asiimov (Field-Tested)', rarity: 'restricted' },
  { hash: 'FAMAS | Mecha Industries (Field-Tested)', rarity: 'restricted' },
  { hash: 'Galil AR | Eco (Field-Tested)', rarity: 'restricted' },
  { hash: 'Five-SeveN | Hyper Beast (Field-Tested)', rarity: 'restricted' },
  { hash: 'MP7 | Bloodsport (Field-Tested)', rarity: 'restricted' },
  { hash: 'SSG 08 | Death Strike (Field-Tested)', rarity: 'restricted' },

  // ===== Classified (pink) — premium mid-high tier =====
  { hash: 'AK-47 | Redline (Field-Tested)', rarity: 'classified' },
  { hash: 'AK-47 | Point Disarray (Field-Tested)', rarity: 'classified' },
  { hash: 'AK-47 | Aquamarine Revenge (Field-Tested)', rarity: 'classified' },
  { hash: 'AK-47 | Bloodsport (Field-Tested)', rarity: 'classified' },
  { hash: 'AK-47 | Neon Rider (Field-Tested)', rarity: 'classified' },
  { hash: 'M4A4 | Desolate Space (Field-Tested)', rarity: 'classified' },
  { hash: 'M4A4 | The Emperor (Field-Tested)', rarity: 'classified' },
  { hash: 'M4A4 | Buzz Kill (Field-Tested)', rarity: 'classified' },
  { hash: 'M4A1-S | Mecha Industries (Field-Tested)', rarity: 'classified' },
  { hash: 'M4A1-S | Decimator (Field-Tested)', rarity: 'classified' },
  { hash: 'AWP | Mortis (Field-Tested)', rarity: 'classified' },
  { hash: 'AWP | Atheris (Field-Tested)', rarity: 'classified' },
  { hash: 'AWP | Redline (Field-Tested)', rarity: 'classified' },
  { hash: 'Desert Eagle | Code Red (Field-Tested)', rarity: 'classified' },
  { hash: 'Desert Eagle | Kumicho Dragon (Field-Tested)', rarity: 'classified' },
  { hash: 'USP-S | Kill Confirmed (Field-Tested)', rarity: 'classified' },
  { hash: 'USP-S | Neo-Noir (Field-Tested)', rarity: 'classified' },
  { hash: 'Glock-18 | Water Elemental (Field-Tested)', rarity: 'classified' },
  { hash: 'P250 | Mehndi (Field-Tested)', rarity: 'classified' },
  { hash: 'P2000 | Fire Elemental (Field-Tested)', rarity: 'classified' },

  // ===== Covert (red) — high-tier rifles =====
  { hash: 'AK-47 | Asiimov (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | Vulcan (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | Fire Serpent (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | The Empress (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | Wild Lotus (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | Gold Arabesque (Field-Tested)', rarity: 'covert' },
  { hash: 'AK-47 | Case Hardened (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A4 | Howl (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A4 | Asiimov (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A4 | Hellfire (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A4 | Poseidon (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A1-S | Hot Rod (Factory New)', rarity: 'covert' },
  { hash: 'M4A1-S | Hyper Beast (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A1-S | Cyrex (Field-Tested)', rarity: 'covert' },
  { hash: 'M4A1-S | Printstream (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Asiimov (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Hyper Beast (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Wildfire (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Neo-Noir (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Lightning Strike (Factory New)', rarity: 'covert' },
  { hash: 'AWP | Dragon Lore (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Medusa (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Gungnir (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | The Prince (Field-Tested)', rarity: 'covert' },
  { hash: 'AWP | Fade (Factory New)', rarity: 'covert' },
  { hash: 'Desert Eagle | Blaze (Factory New)', rarity: 'covert' },
  { hash: 'Desert Eagle | Printstream (Field-Tested)', rarity: 'covert' },
  { hash: 'USP-S | Printstream (Field-Tested)', rarity: 'covert' },
  { hash: 'Glock-18 | Fade (Factory New)', rarity: 'covert' },

  // ===== Knives (gold) — endgame =====
  { hash: '★ Karambit | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Karambit | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Karambit | Slaughter (Field-Tested)', rarity: 'knife' },
  { hash: '★ Karambit | Tiger Tooth (Factory New)', rarity: 'knife' },
  { hash: '★ Karambit | Crimson Web (Field-Tested)', rarity: 'knife' },
  { hash: '★ Karambit | Marble Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Karambit | Case Hardened (Field-Tested)', rarity: 'knife' },
  { hash: '★ Butterfly Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Butterfly Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Butterfly Knife | Tiger Tooth (Factory New)', rarity: 'knife' },
  { hash: '★ Butterfly Knife | Slaughter (Field-Tested)', rarity: 'knife' },
  { hash: '★ M9 Bayonet | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ M9 Bayonet | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ M9 Bayonet | Marble Fade (Factory New)', rarity: 'knife' },
  { hash: '★ M9 Bayonet | Tiger Tooth (Factory New)', rarity: 'knife' },
  { hash: '★ Bayonet | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Bayonet | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Bayonet | Tiger Tooth (Factory New)', rarity: 'knife' },
  { hash: '★ Bowie Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Bowie Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Falchion Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Falchion Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Huntsman Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Huntsman Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Flip Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Flip Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Gut Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Shadow Daggers | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Stiletto Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Stiletto Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Talon Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Talon Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Ursus Knife | Doppler (Factory New)', rarity: 'knife' },
  { hash: '★ Navaja Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Nomad Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Paracord Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Skeleton Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Survival Knife | Fade (Factory New)', rarity: 'knife' },
  { hash: '★ Classic Knife | Fade (Factory New)', rarity: 'knife' },

  // ===== Gloves (gold) — endgame =====
  { hash: '★ Sport Gloves | Pandora\'s Box (Field-Tested)', rarity: 'glove' },
  { hash: '★ Sport Gloves | Vice (Field-Tested)', rarity: 'glove' },
  { hash: '★ Sport Gloves | Hedge Maze (Field-Tested)', rarity: 'glove' },
  { hash: '★ Sport Gloves | Superconductor (Field-Tested)', rarity: 'glove' },
  { hash: '★ Specialist Gloves | Crimson Kimono (Field-Tested)', rarity: 'glove' },
  { hash: '★ Specialist Gloves | Fade (Field-Tested)', rarity: 'glove' },
  { hash: '★ Specialist Gloves | Tiger Strike (Field-Tested)', rarity: 'glove' },
  { hash: '★ Driver Gloves | King Snake (Field-Tested)', rarity: 'glove' },
  { hash: '★ Driver Gloves | Crimson Weave (Field-Tested)', rarity: 'glove' },
  { hash: '★ Driver Gloves | Imperial Plaid (Field-Tested)', rarity: 'glove' },
  { hash: '★ Moto Gloves | Spearmint (Field-Tested)', rarity: 'glove' },
  { hash: '★ Moto Gloves | Cool Mint (Field-Tested)', rarity: 'glove' },
  { hash: '★ Hand Wraps | Slaughter (Field-Tested)', rarity: 'glove' },
  { hash: '★ Hand Wraps | Cobalt Skulls (Field-Tested)', rarity: 'glove' },
  { hash: '★ Hydra Gloves | Case Hardened (Field-Tested)', rarity: 'glove' },
  { hash: '★ Bloodhound Gloves | Charred (Field-Tested)', rarity: 'glove' },
  { hash: '★ Broken Fang Gloves | Jade (Field-Tested)', rarity: 'glove' },
];

function parseUsd(str) {
  if (!str) return null;
  const m = String(str).match(/[\d,]+\.\d{2}/);
  if (!m) return null;
  const cents = Math.round(parseFloat(m[0].replace(/,/g, '')) * 100);
  return Number.isFinite(cents) ? cents : null;
}

async function fetchSearchEntry(hash) {
  const url = `https://steamcommunity.com/market/search/render/?appid=730&query=${encodeURIComponent(hash)}&start=0&count=10&norender=1`;
  const r = await fetch(url, { headers: { 'accept': 'application/json', 'user-agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`search ${r.status}`);
  const json = await r.json();
  if (!json?.results?.length) return null;
  const exact = json.results.find((x) => x.hash_name === hash || x.market_hash_name === hash);
  return exact ?? json.results[0];
}

async function fetchPriceCents(hash) {
  const url = `https://steamcommunity.com/market/priceoverview/?appid=730&currency=1&market_hash_name=${encodeURIComponent(hash)}`;
  const r = await fetch(url, { headers: { 'accept': 'application/json', 'user-agent': 'Mozilla/5.0' } });
  if (!r.ok) return null;
  const json = await r.json();
  if (!json?.success) return null;
  // Prefer median (more stable) -> lowest as fallback
  return parseUsd(json.median_price) ?? parseUsd(json.lowest_price);
}

function buildId(hash) {
  return hash
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function fmt(o) {
  return JSON.stringify(o, null, 2);
}

async function main() {
  console.log(`Fetching ${CURATED.length} skins from Steam Market…`);
  const out = [];
  let i = 0;
  for (const item of CURATED) {
    i++;
    try {
      const [entry, priceCents] = await Promise.all([
        fetchSearchEntry(item.hash),
        fetchPriceCents(item.hash),
      ]);
      if (!entry) {
        console.warn(`  [${i}/${CURATED.length}] MISS: ${item.hash}`);
        await sleep(1100);
        continue;
      }
      const iconUrl = entry?.asset_description?.icon_url;
      if (!iconUrl) {
        console.warn(`  [${i}/${CURATED.length}] NO_ICON: ${item.hash}`);
        await sleep(1100);
        continue;
      }
      const finalCents = priceCents ?? entry?.sell_price ?? null;
      if (finalCents == null || finalCents < 1) {
        console.warn(`  [${i}/${CURATED.length}] NO_PRICE: ${item.hash}`);
        await sleep(1100);
        continue;
      }
      out.push({
        id: buildId(item.hash),
        hashName: item.hash,
        displayName: entry.name ?? item.hash,
        rarity: item.rarity,
        priceCC: finalCents, // 1 CC = $0.01 — Steam returns cents already
        image: `https://community.akamai.steamstatic.com/economy/image/${iconUrl}/360fx360f`,
        nameColor: entry?.asset_description?.name_color ?? null,
        steamSellListings: entry?.sell_listings ?? null,
      });
      console.log(`  [${i}/${CURATED.length}] OK: ${item.hash} = $${(finalCents/100).toFixed(2)}`);
    } catch (err) {
      console.warn(`  [${i}/${CURATED.length}] ERR: ${item.hash} — ${err.message}`);
    }
    // 1.1s spacing — Steam throttles ~1 req/sec.
    await sleep(1100);
  }

  // Sort by price asc; group preview-friendly.
  out.sort((a, b) => a.priceCC - b.priceCC);

  const fileContent = `// AUTO-GENERATED by scripts/gen-upgrader-pool.mjs — do not edit by hand.
// Source: Steam Community Market (priceoverview + search/render).
// Generated: ${new Date().toISOString()}

export type UpgraderRarity = 'milspec' | 'restricted' | 'classified' | 'covert' | 'knife' | 'glove';

export interface UpgraderPoolItem {
  id: string;
  hashName: string;
  displayName: string;
  rarity: UpgraderRarity;
  /** Price in CC (1 CC = $0.01). */
  priceCC: number;
  image: string;
  nameColor: string | null;
  steamSellListings: number | null;
}

export const RARITY_META: Record<UpgraderRarity, { tier: number; label: string; color: string }> = ${fmt(RARITY)};

export const UPGRADER_POOL: UpgraderPoolItem[] = ${fmt(out)};
`;

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, fileContent, 'utf8');
  console.log(`\nWrote ${out.length} skins to ${OUT_FILE}`);
  console.log(`  cheapest: $${(out[0]?.priceCC/100).toFixed(2)}  most expensive: $${(out[out.length-1]?.priceCC/100).toFixed(2)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
