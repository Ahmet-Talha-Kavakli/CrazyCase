#!/usr/bin/env node
// Multiplier bomb v6 — replaces the sticker capsule with a CS-themed
// grenade/bomb shape. Sweet Bonanza uses a bomb for multipliers; we
// match that read while staying CS2-thematic.
//
// Output: apps/web/public/games/skin-bonanza/symbols-v4/multiplier-crate.png
//   (overwrites the previous capsule so all existing imports keep working)

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'symbols-v4');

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
if (!FAL_KEY) { console.error('FAL_API_KEY not set'); process.exit(1); }

const PROMPT = `A CS2 inspired tactical bomb device facing camera centered, smooth dark gunmetal-gray spherical metal casing with chunky bolted seams and reinforced rivets, prominent red glowing digital LED timer display panel on the front in the upper area, short cylindrical detonator antenna on top with red blinking indicator light, slight wear and scratches, dramatic warm key light from upper-left soft cool rim light from right, plain matte light gray background, isolated single object on plain background, NO glow halo around object, NO neon aura, NO holographic effects, NO numbers text labels visible on the bomb, NO timer countdown digits, just the device shape, ultra-detailed photoreal 8K product photography square 1:1 composition`;

async function falGenerate(prompt) {
  const endpoint = 'https://queue.fal.run/fal-ai/flux/dev';
  const submit = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: 'square_hd',
      num_inference_steps: 32,
      num_images: 1,
      enable_safety_checker: false,
      guidance_scale: 4.0,
    }),
  });
  if (!submit.ok) throw new Error(`fal ${submit.status} ${await submit.text()}`);
  const { request_id } = await submit.json();
  let result;
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await fetch(`https://queue.fal.run/fal-ai/flux/requests/${request_id}/status`, {
      headers: { Authorization: `Key ${FAL_KEY}` },
    });
    const data = await status.json();
    if (data.status === 'COMPLETED') {
      const res = await fetch(`https://queue.fal.run/fal-ai/flux/requests/${request_id}`, {
        headers: { Authorization: `Key ${FAL_KEY}` },
      });
      result = await res.json();
      break;
    }
    if (data.status === 'FAILED') throw new Error('fal failed');
  }
  if (!result?.images?.[0]?.url) throw new Error('no image url');
  return result.images[0].url;
}

async function removeBg(imageUrl) {
  const submit = await fetch('https://queue.fal.run/fal-ai/birefnet', {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: imageUrl }),
  });
  if (!submit.ok) throw new Error(`birefnet ${submit.status} ${await submit.text()}`);
  const { request_id } = await submit.json();
  let result;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await fetch(`https://queue.fal.run/fal-ai/birefnet/requests/${request_id}/status`, {
      headers: { Authorization: `Key ${FAL_KEY}` },
    });
    const data = await status.json();
    if (data.status === 'COMPLETED') {
      const res = await fetch(`https://queue.fal.run/fal-ai/birefnet/requests/${request_id}`, {
        headers: { Authorization: `Key ${FAL_KEY}` },
      });
      result = await res.json();
      break;
    }
    if (data.status === 'FAILED') throw new Error('birefnet failed');
  }
  return result?.image?.url ?? null;
}

async function downloadImage(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(outPath, buf);
}

await mkdir(OUT_DIR, { recursive: true });
const outPath = path.join(OUT_DIR, 'multiplier-crate.png');
process.stdout.write('→ multiplier bomb ... ');
try {
  const raw = await falGenerate(PROMPT);
  process.stdout.write('gen-ok, bg-remove... ');
  const cleaned = await removeBg(raw);
  if (cleaned) {
    await downloadImage(cleaned, outPath);
    console.log('transparent ok');
  } else {
    await downloadImage(raw, outPath);
    console.log('raw');
  }
} catch (e) {
  console.log(`FAIL: ${e.message}`);
}
