#!/usr/bin/env node
// Premium key art for the Free Spins entry screen. Designed to sit behind
// the "FREE SPINS" headline — needs dramatic lighting + open central area
// so the typography stays legible.

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'backgrounds');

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

const PROMPT = `A cinematic dramatic dark hero key art composition, single brilliant golden polished CS2 weapon case crate hero object centered in the lower-third of the frame with chunky black metal hinges and reinforced corners, the case is sharply lit and glowing softly emitting warm divine light, dramatic golden volumetric god rays radiating outward from the case upward filling the scene, swirling warm dust particles in the light beams, deep moody dark backdrop fading to black at the edges, rich amber gold and warm orange palette accented with deep teal shadow, premium cinematic 8K video game key art quality, ultra-wide 16:9 cinematic composition, upper half intentionally darker and emptier for headline overlay, no people no text no logos no UI elements, photoreal 3D render`;

async function falGenerate(prompt) {
  const endpoint = 'https://queue.fal.run/fal-ai/flux/dev';
  const submit = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: 'landscape_16_9',
      num_inference_steps: 32,
      num_images: 1,
      enable_safety_checker: false,
      guidance_scale: 3.8,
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

async function downloadImage(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(outPath, buf);
}

await mkdir(OUT_DIR, { recursive: true });
const outPath = path.join(OUT_DIR, 'fs-entry.jpg');
process.stdout.write('→ fs-entry ... ');
try {
  const url = await falGenerate(PROMPT);
  await downloadImage(url, outPath);
  console.log('ok');
} catch (e) {
  console.log(`FAIL: ${e.message}`);
}
