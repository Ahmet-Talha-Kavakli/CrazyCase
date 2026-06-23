#!/usr/bin/env node
/**
 * Generate the 3 mines tile assets via Fal.ai:
 *   - tile-closed.png  — unrevealed mystery tile
 *   - tile-gem.png     — safe reveal, cyan/teal crystal
 *   - tile-bomb.png    — bomb reveal, red/orange
 *
 * Pipeline (per asset):
 *   1. Recraft V3 text-to-image (1024×1024 digital illustration)
 *   2. Bria background-remove → true alpha PNG
 *   3. Save to apps/web/public/games/mines/<name>.png
 *
 * Cost: ~$0.058 per asset × 3 = ~$0.18 total.
 *
 * Usage:
 *   FAL_API_KEY=... node scripts/generate-mines-assets.mjs
 *   # or with the key already in apps/web/.env.local:
 *   node scripts/generate-mines-assets.mjs
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUTPUT_DIR = resolve(ROOT, 'apps/web/public/games/mines');

// ---------------------------------------------------------------------------
// Load FAL_API_KEY (env var wins, else .env.local)
// ---------------------------------------------------------------------------

async function loadKey() {
  if (process.env.FAL_API_KEY) return process.env.FAL_API_KEY;
  const envPath = resolve(ROOT, 'apps/web/.env.local');
  try {
    const text = await readFile(envPath, 'utf8');
    const match = text.match(/^\s*FAL_API_KEY\s*=\s*(.+?)\s*$/m);
    if (match) {
      let v = match[1].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      return v;
    }
  } catch {
    /* ignore */
  }
  throw new Error('FAL_API_KEY not found in env or apps/web/.env.local');
}

// ---------------------------------------------------------------------------
// Recraft V3
// ---------------------------------------------------------------------------

// Flux Schnell: cheap (~$0.003/image), fast, decent quality for stylised assets.
// Note: the queue uses the parent app URL for status — `/fal-ai/flux/requests/<id>`.
const FLUX_SUBMIT = 'https://queue.fal.run/fal-ai/flux/schnell';
const FLUX_STATUS_BASE = 'https://queue.fal.run/fal-ai/flux/requests';

async function fluxGenerate(prompt, key) {
  const submit = await fetch(FLUX_SUBMIT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Key ${key}`,
    },
    body: JSON.stringify({
      prompt,
      image_size: 'square_hd',
      num_inference_steps: 4,
      enable_safety_checker: false,
    }),
  });
  if (!submit.ok) {
    throw new Error(`Flux submit failed: ${submit.status} ${await submit.text()}`);
  }
  const { request_id } = await submit.json();
  if (!request_id) throw new Error('Flux: no request_id in submit response');

  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const status = await fetch(`${FLUX_STATUS_BASE}/${request_id}/status`, {
      headers: { authorization: `Key ${key}` },
    });
    if (!status.ok) continue;
    const sj = await status.json();
    if (sj.status === 'COMPLETED') {
      const result = await fetch(`${FLUX_STATUS_BASE}/${request_id}`, {
        headers: { authorization: `Key ${key}` },
      });
      const rj = await result.json();
      const url = rj.images?.[0]?.url;
      if (!url) throw new Error('Flux: no image url in completed response');
      return url;
    }
    if (sj.status === 'FAILED') {
      throw new Error(`Flux failed: ${JSON.stringify(sj)}`);
    }
  }
  throw new Error('Flux polling timed out');
}

// ---------------------------------------------------------------------------
// Bria background remove
// ---------------------------------------------------------------------------

const BRIA_ENDPOINT = 'https://queue.fal.run/fal-ai/bria/background/remove';
// Fal queue collapses to the parent app for status lookups: /fal-ai/bria/requests
const BRIA_STATUS_BASE = 'https://queue.fal.run/fal-ai/bria/requests';

async function briaRemoveBackground(imageUrl, key) {
  const submit = await fetch(BRIA_ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Key ${key}`,
    },
    body: JSON.stringify({ image_url: imageUrl }),
  });
  if (!submit.ok) {
    throw new Error(`Bria submit failed: ${submit.status} ${await submit.text()}`);
  }
  const { request_id } = await submit.json();
  if (!request_id) throw new Error('Bria: no request_id in submit response');

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const status = await fetch(`${BRIA_STATUS_BASE}/${request_id}/status`, {
      headers: { authorization: `Key ${key}` },
    });
    if (!status.ok) continue;
    const sj = await status.json();
    if (sj.status === 'COMPLETED') {
      const result = await fetch(`${BRIA_STATUS_BASE}/${request_id}`, {
        headers: { authorization: `Key ${key}` },
      });
      const rj = await result.json();
      const url = rj.image?.url ?? rj.images?.[0]?.url;
      if (!url) throw new Error(`Bria: no image url in completed response: ${JSON.stringify(rj)}`);
      return url;
    }
    if (sj.status === 'FAILED') {
      throw new Error(`Bria failed: ${JSON.stringify(sj)}`);
    }
  }
  throw new Error('Bria polling timed out');
}

// ---------------------------------------------------------------------------
// Asset definitions
// ---------------------------------------------------------------------------

const ASSETS = [
  {
    name: 'tile-closed',
    prompt:
      'Premium 3D-rendered square game tile button, deep obsidian black glossy glass material with subtle cyan rim glow, embossed minimalist question mark glyph in the centre, soft top-down studio reflections, hyper polished surface, centered composition, isolated on a flat solid #0B0F17 background, octane render, Stake.com casino mines tile aesthetic, no text, no watermark, no border',
  },
  {
    name: 'tile-gem',
    prompt:
      'Single brilliant-cut diamond gemstone with cyan teal tint, premium 3D render, classic round shape, smooth polished surface, soft inner glow, clean minimal facets, gentle aqua highlight on top, centered composition, isolated on a flat solid #0B0F17 background, glossy, simple elegant icon, Stake casino reward gem aesthetic, no text, no watermark, no border, no extra elements',
  },
  {
    name: 'tile-bomb',
    prompt:
      'Glossy black cast-iron spherical cartoon bomb with a short lit fuse emitting bright orange flame and red ember sparks, premium 3D render, dramatic rim lighting, slight metallic highlights, centered composition, isolated on a flat solid #0B0F17 background, hyper-detailed game asset icon, Stake mines bomb tile aesthetic, no text, no watermark, no border',
  },
];

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function downloadTo(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
}

async function main() {
  const key = await loadKey();
  console.log('Fal.ai key loaded ✓');
  console.log(`Output dir: ${OUTPUT_DIR}`);

  // Optional CLI filter: `node script.mjs tile-gem` regenerates only that asset.
  const filter = process.argv.slice(2);
  const queue = filter.length > 0 ? ASSETS.filter((a) => filter.includes(a.name)) : ASSETS;
  if (filter.length > 0 && queue.length === 0) {
    throw new Error(`Unknown asset(s): ${filter.join(', ')}`);
  }

  for (const asset of queue) {
    console.log(`\n→ ${asset.name}`);
    console.log('  flux …');
    const rawUrl = await fluxGenerate(asset.prompt, key);
    console.log(`  flux url: ${rawUrl}`);
    let finalUrl = rawUrl;
    try {
      console.log('  bria remove-bg …');
      finalUrl = await briaRemoveBackground(rawUrl, key);
      console.log(`  alpha url: ${finalUrl}`);
    } catch (err) {
      console.log(`  bria skipped: ${err.message.slice(0, 120)}`);
      console.log('  → saving raw image (with solid background)');
    }
    const dest = resolve(OUTPUT_DIR, `${asset.name}.png`);
    await downloadTo(finalUrl, dest);
    console.log(`  saved ✓ ${dest}`);
  }
  console.log('\nAll 3 assets generated.');
}

main().catch((err) => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
