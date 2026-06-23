#!/usr/bin/env node
// Skin Bonanza symbol set v2 — stylized 3D toon renders with strong silhouettes
// and saturated colors. Goal: each symbol is instantly distinguishable at
// 80×80 px in a slot grid. v1 outputs were too photoreal/dark.
//
// Output: apps/web/public/games/skin-bonanza/symbols-v2/<slug>.png

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'symbols-v2');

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

// Shared style — must produce slot-game icons, not catalog photos.
const STYLE = `
stylized 3D game icon style, bold thick black outline cel-shaded toon render,
vibrant saturated colors with high contrast, dramatic rim light and inner glow,
floating midair against fully transparent background, single object centered with even margin,
chunky proportions, exaggerated forms, instantly recognizable silhouette,
inspired by Overwatch / Team Fortress / casino slot machine icon style,
NOT photoreal, NOT realistic, NOT catalog photo, NOT dark or moody,
clean and bright presentation, slot machine paytable icon quality,
no text no logos no UI no background, square composition
`.trim().replace(/\s+/g, ' ');

// Each symbol's IDENTITY is captured by silhouette + color + characteristic pose.
const SYMBOLS = [
  // ─── Tier 5: Knife (highest) ─────────────────────────────────────────
  {
    slug: 'karambit',
    prompt: `A CS2 Karambit knife with bright glowing electric blue and crimson red gradient blade, hooked curved silhouette pointing upward, golden ringed handle, ${STYLE}`,
  },
  // ─── Tier 4: AWP sniper ──────────────────────────────────────────────
  {
    slug: 'awp',
    prompt: `A CS2 AWP sniper rifle in characteristic horizontal pose with prominent scope, dragon-lore deep emerald-green body with bright golden ornate filigree dragon engraving, large recognizable scope silhouette on top, ${STYLE}`,
  },
  // ─── Tier 3: AK-47 ───────────────────────────────────────────────────
  {
    slug: 'ak47',
    prompt: `A CS2 AK-47 assault rifle in horizontal pose with banana-curved magazine clearly visible, bright fire-red body with golden flame serpent design, wooden stock, iconic AK silhouette, ${STYLE}`,
  },
  // ─── Tier 2: M4A4 ────────────────────────────────────────────────────
  {
    slug: 'm4a4',
    prompt: `A CS2 M4A4 assault rifle in horizontal pose with straight magazine, white body with vibrant red and orange flames graphic, sleek modern silhouette distinct from AK-47, ${STYLE}`,
  },
  // ─── Tier 1: Desert Eagle ────────────────────────────────────────────
  {
    slug: 'deagle',
    prompt: `A CS2 Desert Eagle massive pistol in angled three-quarter view with prominent muzzle, chrome silver body with bright orange yellow flame blaze pattern, exaggerated big and chunky handgun silhouette, ${STYLE}`,
  },
  // ─── Tier 1: USP-S ───────────────────────────────────────────────────
  {
    slug: 'usps',
    prompt: `A CS2 USP-S compact pistol with attached suppressor barrel clearly visible, tactical matte black body with bright cyan blue and white anime graphic art, ${STYLE}`,
  },
  // ─── Low: Glock-18 ───────────────────────────────────────────────────
  {
    slug: 'glock',
    prompt: `A CS2 Glock-18 pistol in angled view, bright purple pink magenta yellow fade chrome gradient finish, polymer frame, shorter compact silhouette, ${STYLE}`,
  },
  // ─── Low: P250 ───────────────────────────────────────────────────────
  {
    slug: 'p250',
    prompt: `A CS2 P250 pistol in angled view, bright deep red body with intricate white mandala henna pattern, rounded boxy silhouette, ${STYLE}`,
  },
  // ─── Lowest: Five-SeveN ──────────────────────────────────────────────
  {
    slug: 'fiveseven',
    prompt: `A CS2 Five-SeveN pistol in angled view, bright vibrant rainbow psychedelic hyper-beast monster face graphic with bright pink purple cyan colors, ${STYLE}`,
  },
  // ─── Scatter: Gold Case ──────────────────────────────────────────────
  {
    slug: 'scatter-case',
    prompt: `A CS2 weapon case crate floating midair, brilliant glowing golden metallic finish with bright shimmering particles around it, iconic chunky lock and hinges, emanating bright warm golden divine light glow halo, ${STYLE}`,
  },
  // ─── Multiplier Crate ────────────────────────────────────────────────
  {
    slug: 'multiplier-crate',
    prompt: `A magical floating sticker capsule, brilliant emerald green prismatic crystalline gemstone finish with bright shimmering sparkles, glowing golden trim and bright inner energy core radiating green divine light glow, levitating with magical aura, ${STYLE}`,
  },
];

async function falGenerate(prompt) {
  // flux/dev for stylized, saturated output (proper steps for fidelity).
  const endpoint = 'https://queue.fal.run/fal-ai/flux/dev';
  const submit = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: 'square_hd',
      num_inference_steps: 28,
      num_images: 1,
      enable_safety_checker: false,
      guidance_scale: 3.5,
    }),
  });
  if (!submit.ok) {
    throw new Error(`fal ${submit.status} ${await submit.text()}`);
  }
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
