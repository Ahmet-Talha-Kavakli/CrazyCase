#!/usr/bin/env node
// Mines tile art — gold bullion (win) + C4 plastic explosive (loss).
// Hellcs2 / Stake / Roobet visual quality. Square 1:1, transparent-friendly,
// centred so they sit cleanly inside the tile.
//
// Output: apps/web/public/games/mines/tile-gold.png + tile-c4.png
// Usage: cd apps/web && node scripts/gen-mines-tiles.mjs [slug...]

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'mines');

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

const SCENES = [
  {
    slug: 'tile-gold',
    aspect: 'square_hd',
    prompt:
      'A small tight pile of three glossy plain gold coins stacked on top of each other slightly tilted, plus a tiny gold bullion bar resting on the side, completely smooth surfaces with no engravings or markings, centred dead in the middle of the frame filling most of the canvas, warm amber glow radiating outward, golden sparkles around them, soft golden rim lighting, deep saturated yellow-gold metallic surface reflecting light, dark obsidian backdrop with subtle radial vignette, no text, no letters, no numbers, no logos, no signature, no engravings, smooth coins, photoreal 3D render, centred premium product hero shot, casino jackpot reward aesthetic',
  },
  {
    slug: 'tile-c4',
    aspect: 'square_hd',
    prompt:
      'A single ominous 3D block of grey C4 plastic explosive with a glowing red digital countdown timer panel and a few coloured wires (red and black) attached, floating dead-centre in mid-air with menacing red glow underneath, a few electric red sparks around it, soft red rim lighting on the matte grey surface, deep crimson red shadow on dark obsidian backdrop with a vignette, no text, no readable numbers on display, no letters, no logos, photoreal 3D render, centred premium product shot, tactical danger aesthetic, hellcase-quality',
  },
];

const FAL_BASE = 'https://queue.fal.run/fal-ai/flux/schnell';

async function submitJob(prompt, aspect) {
  const res = await fetch(FAL_BASE, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${FAL_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      negative_prompt: 'text, letters, numbers, words, logos, brand names, watermark, signature, ui buttons, dialog box, hands, fingers, blurry, low quality, deformed, cartoon, anime, flat illustration, sticker',
      image_size: aspect,
      num_inference_steps: 4,
      enable_safety_checker: true,
    }),
  });
  if (!res.ok) throw new Error(`submit ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.request_id) throw new Error('no request_id');
  return data.request_id;
}

async function pollResult(requestId, { timeoutMs = 120_000, intervalMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`https://queue.fal.run/fal-ai/flux/requests/${requestId}`, {
      headers: { 'Authorization': `Key ${FAL_KEY}` },
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { _raw: text }; }
    if (res.ok && data.images?.[0]?.url) return data.images[0].url;
    if (res.status === 400 && typeof data.detail === 'string' && /still in progress/i.test(data.detail)) {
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
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await mkdir(path.dirname(destPath), { recursive: true });
  await writeFile(destPath, buf);
  return buf.length;
}

async function generateOne(scene, idx, total) {
  // Flux schnell returns jpg from queue — fine for tile use, dark backdrop blends with tile bg
  const destPath = path.join(OUT_DIR, `${scene.slug}.jpg`);
  console.log(`[${idx + 1}/${total}] ${scene.slug}: submitting...`);
  const reqId = await submitJob(scene.prompt, scene.aspect);
  console.log(`  request ${reqId}`);
  const url = await pollResult(reqId);
  const bytes = await downloadImage(url, destPath);
  console.log(`  saved ${path.relative(ROOT, destPath)} (${(bytes / 1024).toFixed(0)} KB)`);
}

(async () => {
  await mkdir(OUT_DIR, { recursive: true });
  const filter = process.argv.slice(2);
  const queue = filter.length > 0
    ? SCENES.filter((s) => filter.includes(s.slug))
    : SCENES;
  if (queue.length === 0) {
    console.error('No matching scenes. Available:', SCENES.map((s) => s.slug).join(', '));
    process.exit(1);
  }
  await Promise.all(queue.map((s, i) => generateOne(s, i, queue.length).catch((err) => {
    console.error(`  ${s.slug} failed:`, err.message);
  })));
  console.log('\nDone.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
