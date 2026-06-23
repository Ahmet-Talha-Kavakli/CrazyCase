#!/usr/bin/env node
// Generates AI game tile artwork via Fal.ai flux/schnell and saves to
// apps/web/public/games/<slug>/tile.jpg. Run once when adding/changing games.
//
// Usage:  cd apps/web && node scripts/gen-game-tiles.mjs
//
// Env: FAL_API_KEY (loaded from .env.local automatically).

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games');

// ---- Load env from .env.local ------------------------------------------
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
const FAL_KEY = process.env.FAL_API_KEY;
if (!FAL_KEY) {
  console.error('FAL_API_KEY not set');
  process.exit(1);
}

// ---- Style — applied to every prompt -----------------------------------
// Strong, consistent style hooks so every tile feels like the same family.
const STYLE = [
  'centered icon-style 3D render',
  'dark gaming UI background',
  'subtle radial glow',
  'high contrast neon accent',
  'square composition',
  'product photography of a single hero element',
  'no text, no UI chrome, no watermark',
  'depth of field, soft shadows',
  'premium app store icon vibe',
].join(', ');

const NEGATIVE = 'text, letters, logos, watermark, ui buttons, dialog box, hands, fingers, blurry, low quality';

// ---- Per-game prompt deck ----------------------------------------------
const GAMES = [
  { slug: 'case-battles',
    prompt: 'Two glowing CS2 weapon cases clashing with sparks flying between them, electric blue energy arc, crossed swords silhouette behind' },
  { slug: 'crash',
    prompt: 'A cinematic Aviator-style red airplane silhouette climbing steeply across a glowing exponential graph curve, fiery contrail behind, dramatic chart line going up to the right, neon orange-red atmosphere, dark stock-market grid faintly visible in background, 3D render' },
  { slug: 'roulette',
    prompt: 'A spinning casino roulette wheel viewed from a 3/4 angle, glossy red and black pockets, golden ball mid-flight with motion blur, emerald felt' },
  { slug: 'mines',
    prompt: 'A 3D grid with one tile lifted revealing a glowing diamond, neighbouring tile cracked with a hint of a mine, purple electric glow' },
  { slug: 'plinko',
    prompt: 'A glowing pinball dropping through a triangular peg field, golden particle trail behind, neon yellow and amber bounce highlights' },
  { slug: 'upgrader',
    prompt: 'A small dull pistol skin transforming into a glowing knife with an upward arrow of orange energy, particle wisps, transformation moment' },
  { slug: 'tower',
    prompt: 'A vertical stack of glowing tiles forming a tower, top tier lit electric blue, lower tiers dimmer, cubic geometric architecture, ascending arrow energy' },
  { slug: 'dice',
    prompt: 'Two glowing red dice mid-air showing 6 and 6 on top, neon red rims, sparks at impact point, casino floor at base' },
  { slug: 'case-opening',
    prompt: 'An open CS2 weapon case with golden light beam shooting upward, a single floating premium skin silhouette inside, ethereal mist' },
  { slug: 'contracts',
    prompt: 'Three smaller skin silhouettes merging into one larger glowing skin through an alchemy circle, purple magical energy, particle swirl' },
  { slug: 'lava',
    prompt: 'A potato sitting on a glowing chest lid above bubbling lava, hot orange flames rising, dramatic bottom lighting' },
  { slug: 'coinflip',
    prompt: 'A golden coin spinning mid-air showing both faces blurred, motion streaks, two-tone metallic luxury, neon rim light' },
  { slug: 'skin-bonanza',
    prompt: 'A premium golden CS2 weapon case crate centered with a curved CS2 karambit knife and AK-47 rifle silhouettes flanking it, cascading glowing emerald sticker capsules tumbling down through the scene around them like fruit in a slot machine cluster, warm Mirage rooftop sunset gradient backdrop with deep teal and amber palette, dramatic volumetric god rays, swirling dust particles, premium cinematic 3D render slot machine key art' },
];

// ---- Fal queue helpers --------------------------------------------------

const FAL_BASE = 'https://queue.fal.run/fal-ai/flux/schnell';

async function submitJob(prompt) {
  const res = await fetch(FAL_BASE, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${FAL_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: `${prompt}, ${STYLE}`,
      negative_prompt: NEGATIVE,
      image_size: 'square_hd',
      num_inference_steps: 4,
      enable_safety_checker: true,
    }),
  });
  if (!res.ok) {
    throw new Error(`submit ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  if (!data.request_id) throw new Error(`no request_id: ${JSON.stringify(data)}`);
  return data.request_id;
}

async function pollResult(requestId, { timeoutMs = 120_000, intervalMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  // Fal queue returns:
  //   - 200 + images[] when ready
  //   - 400 + { detail: "Request is still in progress" } while running (NOT an error)
  //   - 200 + status JSON in other intermediate states
  while (Date.now() < deadline) {
    const res = await fetch(`https://queue.fal.run/fal-ai/flux/requests/${requestId}`, {
      headers: { 'Authorization': `Key ${FAL_KEY}` },
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { _raw: text }; }
    if (res.ok && data.images?.[0]?.url) return data.images[0].url;
    if (res.status === 400 && typeof data.detail === 'string' && /still in progress/i.test(data.detail)) {
      // Expected during generation — keep polling.
      await new Promise((r) => setTimeout(r, intervalMs));
      continue;
    }
    if (data.status === 'FAILED' || (data.error && !data.detail)) {
      throw new Error(`generation failed: ${text}`);
    }
    if (!res.ok && res.status !== 400) {
      throw new Error(`poll ${res.status}: ${text}`);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`timed out polling ${requestId}`);
}

async function downloadImage(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(destPath), { recursive: true });
  await writeFile(destPath, buf);
  return buf.length;
}

// ---- Run -----------------------------------------------------------------

async function generateOne(game, idx) {
  const tileDir = path.join(OUT_DIR, game.slug);
  const destPath = path.join(tileDir, 'tile.jpg');
  console.log(`[${idx + 1}/${GAMES.length}] ${game.slug}: submitting...`);
  const reqId = await submitJob(game.prompt);
  console.log(`  request ${reqId}`);
  const url = await pollResult(reqId);
  const bytes = await downloadImage(url, destPath);
  console.log(`  saved ${path.relative(ROOT, destPath)} (${(bytes / 1024).toFixed(0)} KB)`);
}

(async () => {
  await mkdir(OUT_DIR, { recursive: true });

  // Take a slug filter from CLI args, e.g. `node gen-game-tiles.mjs crash mines`
  const filter = process.argv.slice(2);
  const queue = filter.length > 0
    ? GAMES.filter((g) => filter.includes(g.slug))
    : GAMES;

  if (queue.length === 0) {
    console.error('No matching games. Available slugs:', GAMES.map((g) => g.slug).join(', '));
    process.exit(1);
  }

  // Run in 3-wide batches to be polite to the queue.
  const BATCH = 3;
  for (let i = 0; i < queue.length; i += BATCH) {
    const slice = queue.slice(i, i + BATCH);
    await Promise.all(slice.map((g, j) => generateOne(g, i + j).catch((err) => {
      console.error(`  ${g.slug} failed:`, err.message);
    })));
  }
  console.log(`\nDone. Generated ${queue.length} tiles in ${path.relative(ROOT, OUT_DIR)}/`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
