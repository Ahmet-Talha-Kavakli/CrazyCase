#!/usr/bin/env node
// Skin Bonanza symbol set generator. Fal.ai flux/schnell — produces 1024x1024
// transparent-friendly square renders for each CS2 weapon symbol. Output:
// apps/web/public/games/skin-bonanza/symbols/<slug>.png

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'symbols');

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

const STYLE = 'centered single object floating against transparent dark void background, premium CS2 game item render, dramatic studio rim lighting with single soft accent, 8K ultra-detailed 3D render, glossy metal materials, no text, no logo, no UI, no people, square composition, item perfectly centered with even margin, photoreal';

const SYMBOLS = [
  // High tier (knives + AWP)
  { slug: 'karambit', prompt: `A CS2 Karambit Doppler knife with curved blade and ruby-blue gradient sapphire pattern, golden trim, ${STYLE}` },
  { slug: 'awp', prompt: `A CS2 AWP Dragon Lore sniper rifle with intricate golden dragon engraving on dark forest green body, ${STYLE}` },
  { slug: 'ak47', prompt: `A CS2 AK-47 Fire Serpent assault rifle with green serpent and golden engraving, ${STYLE}` },
  { slug: 'm4a4', prompt: `A CS2 M4A4 Howl assault rifle with red and orange howling wolf graphic on white body, ${STYLE}` },
  // Low tier (pistols)
  { slug: 'deagle', prompt: `A CS2 Desert Eagle Blaze pistol with bright orange flame pattern on chrome body, ${STYLE}` },
  { slug: 'usps', prompt: `A CS2 USP-S Kill Confirmed pistol with anime-style military graphic on tactical black body, ${STYLE}` },
  { slug: 'glock', prompt: `A CS2 Glock-18 Fade pistol with purple-pink-yellow gradient fade chrome finish, ${STYLE}` },
  { slug: 'p250', prompt: `A CS2 P250 Mehndi pistol with intricate ornate red mandala pattern on white body, ${STYLE}` },
  { slug: 'fiveseven', prompt: `A CS2 Five-SeveN Hyper Beast pistol with colorful psychedelic monster graphic, ${STYLE}` },
  // Scatter
  { slug: 'scatter-case', prompt: `A CS2 weapon case with brilliant golden metallic finish floating midair, soft inner emerald glow radiating from edges, glowing aura, premium loot item, ${STYLE}` },
  // Multiplier crate (background asset, number overlaid in CSS)
  { slug: 'multiplier-crate', prompt: `A CS2 sticker capsule with rich emerald green prismatic crystalline finish, holographic shimmer, golden trim and accents, floating midair, ${STYLE}` },
];

async function falGenerate(prompt) {
  const submit = await fetch('https://queue.fal.run/fal-ai/flux/schnell', {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: 'square_hd',
      num_inference_steps: 4,
      num_images: 1,
      enable_safety_checker: false,
    }),
  });
  if (!submit.ok) throw new Error(`fal submit ${submit.status} ${await submit.text()}`);
  const { request_id } = await submit.json();

  let result;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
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
    if (data.status === 'FAILED') throw new Error('fal request failed');
  }
  if (!result?.images?.[0]?.url) throw new Error('no image url returned');
  return result.images[0].url;
}

async function downloadImage(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(outPath, buf);
}

const ONLY = process.argv.slice(2);
const targets = ONLY.length > 0 ? SYMBOLS.filter((s) => ONLY.includes(s.slug)) : SYMBOLS;

await mkdir(OUT_DIR, { recursive: true });

for (const sym of targets) {
  const outPath = path.join(OUT_DIR, `${sym.slug}.png`);
  if (existsSync(outPath) && !ONLY.includes(sym.slug)) {
    console.log(`✓ skip ${sym.slug} (exists)`);
    continue;
  }
  process.stdout.write(`→ ${sym.slug} ... `);
  try {
    const url = await falGenerate(sym.prompt);
    await downloadImage(url, outPath);
    console.log('ok');
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
  }
}

console.log('\nDone. Out:', OUT_DIR);
