#!/usr/bin/env node
/**
 * Generate the 3 tower tile assets via Fal.ai:
 *   - tile-closed.png  — stone tower block, locked
 *   - tile-safe.png    — golden stair step (the safe path up)
 *   - tile-trap.png    — falling rock / dark void (the loss)
 *
 * Mirrors the mines asset pipeline: Flux Schnell + Bria background remove.
 * Cost: ~$0.06 per asset × 3 = ~$0.18 total.
 *
 * Usage:
 *   node scripts/generate-tower-assets.mjs
 *   node scripts/generate-tower-assets.mjs tile-safe   # only one asset
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUTPUT_DIR = resolve(ROOT, 'apps/web/public/games/tower');

async function loadKey() {
  if (process.env.FAL_API_KEY) return process.env.FAL_API_KEY;
  const envPath = resolve(ROOT, 'apps/web/.env.local');
  const text = await readFile(envPath, 'utf8');
  const match = text.match(/^\s*FAL_API_KEY\s*=\s*(.+?)\s*$/m);
  if (!match) throw new Error('FAL_API_KEY not found');
  let v = match[1].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1);
  }
  return v;
}

const FLUX_SUBMIT = 'https://queue.fal.run/fal-ai/flux/schnell';
const FLUX_STATUS_BASE = 'https://queue.fal.run/fal-ai/flux/requests';
const BRIA_SUBMIT = 'https://queue.fal.run/fal-ai/bria/background/remove';
const BRIA_STATUS_BASE = 'https://queue.fal.run/fal-ai/bria/requests';

async function fluxGenerate(prompt, key) {
  const submit = await fetch(FLUX_SUBMIT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Key ${key}` },
    body: JSON.stringify({
      prompt,
      image_size: 'square_hd',
      num_inference_steps: 4,
      enable_safety_checker: false,
    }),
  });
  if (!submit.ok) throw new Error(`Flux submit: ${submit.status} ${await submit.text()}`);
  const { request_id } = await submit.json();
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
      if (!url) throw new Error('Flux: no image url');
      return url;
    }
    if (sj.status === 'FAILED') throw new Error(`Flux failed: ${JSON.stringify(sj)}`);
  }
  throw new Error('Flux timeout');
}

async function briaRemoveBackground(imageUrl, key) {
  const submit = await fetch(BRIA_SUBMIT, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Key ${key}` },
    body: JSON.stringify({ image_url: imageUrl }),
  });
  if (!submit.ok) throw new Error(`Bria submit: ${submit.status} ${await submit.text()}`);
  const { request_id } = await submit.json();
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
      if (!url) throw new Error('Bria: no url');
      return url;
    }
    if (sj.status === 'FAILED') throw new Error(`Bria failed: ${JSON.stringify(sj)}`);
  }
  throw new Error('Bria timeout');
}

const ASSETS = [
  {
    name: 'tile-closed',
    prompt:
      'Solid dark obsidian stone tower brick block, premium 3D render, ancient masonry texture, subtle cyan rune glow on the surface edges, polished facets, square block shape, centered composition, isolated on a flat solid #0B0F17 background, game asset icon, Stake tower casino aesthetic, no text, no watermark, no border',
  },
  {
    name: 'tile-safe',
    prompt:
      'Glowing golden stair step block with upward arrow rune carved on top, premium 3D render, polished marble base with gold leaf overlay, warm amber inner light, ancient ascending path symbol, centered composition, isolated on a flat solid #0B0F17 background, game asset reward icon, Stake tower casino safe path aesthetic, no text, no watermark, no border',
  },
  {
    name: 'tile-trap',
    prompt:
      'Cracked broken stone tile collapsing into a dark void abyss, premium 3D render, falling rock debris, deep red and orange ember glow rising from the crack, dramatic lighting, centered composition, isolated on a flat solid #0B0F17 background, game asset trap icon, Stake tower casino fall aesthetic, no text, no watermark, no border',
  },
];

async function downloadTo(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download: ${res.status}`);
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  const key = await loadKey();
  console.log('Fal.ai key loaded ✓');
  console.log(`Output dir: ${OUTPUT_DIR}`);
  await import('node:fs/promises').then((m) => m.mkdir(OUTPUT_DIR, { recursive: true }));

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
    }
    const dest = resolve(OUTPUT_DIR, `${asset.name}.png`);
    await downloadTo(finalUrl, dest);
    console.log(`  saved ✓`);
  }
  console.log('\nAll tower assets generated.');
}

main().catch((err) => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
