#!/usr/bin/env node
// Skin Bonanza symbol set v3 — disciplined photoreal CS2 skin renders.
// Rules:
//   - NO neon glow halos / holographic effects
//   - NO white/light backgrounds (must be dark/black)
//   - NO text overlays / watermarks
//   - Consistent lighting + framing across all 11 symbols
//   - Cinematic studio rim light only (no colored halos)
//   - Steam Workshop / inspect-screen quality pose
//
// Output: apps/web/public/games/skin-bonanza/symbols-v3/<slug>.png

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'symbols-v3');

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

const STYLE = `
ultra-detailed photoreal CS2 weapon skin product render,
cinematic studio rim lighting from upper-left, single object centered with even margin,
deep matte black void background, soft radial vignette around object,
crisp focus on weapon, shallow depth of field, dramatic high-contrast lighting,
ABSOLUTELY NO neon glow halo, NO colored aura around object, NO holographic effects,
NO text, NO watermark, NO logo, NO numbers, NO UI elements, NO white background,
NO bright background, NO studio backdrop, NO lens flares,
single isolated object on pure black, professional gun catalog photography style,
8K ultra-detailed, square 1:1 composition
`.trim().replace(/\s+/g, ' ');

const SYMBOLS = [
  {
    slug: 'karambit',
    prompt: `A CS2 Karambit Doppler knife, curved hooked blade pointing upward with deep sapphire-blue and ruby-red gradient pattern, golden ringed handle, ${STYLE}`,
  },
  {
    slug: 'awp',
    prompt: `A CS2 AWP Dragon Lore sniper rifle in horizontal pose, dark forest-green body with intricate golden dragon engraving, prominent black scope on top, ${STYLE}`,
  },
  {
    slug: 'ak47',
    prompt: `A CS2 AK-47 Fire Serpent assault rifle in horizontal pose, banana-curved magazine clearly visible, green body with golden serpent engraving and red flame accents, wooden stock, ${STYLE}`,
  },
  {
    slug: 'm4a4',
    prompt: `A CS2 M4A4 Howl assault rifle in horizontal pose, straight magazine, off-white body with bold red howling wolf graphic, sleek modern shape, ${STYLE}`,
  },
  {
    slug: 'deagle',
    prompt: `A CS2 Desert Eagle Blaze pistol in angled three-quarter view, chunky muzzle, chrome silver body with bright orange flame blaze pattern, massive handgun silhouette, ${STYLE}`,
  },
  {
    slug: 'usps',
    prompt: `A CS2 USP-S Kill Confirmed pistol with prominent attached suppressor barrel, tactical matte black body with detailed anime military graphic, ${STYLE}`,
  },
  {
    slug: 'glock',
    prompt: `A CS2 Glock-18 Fade pistol in angled view, polymer frame with purple-pink-yellow gradient fade chrome finish, compact silhouette, ${STYLE}`,
  },
  {
    slug: 'p250',
    prompt: `A CS2 P250 Mehndi pistol in angled view, deep red body with intricate white ornate mandala henna pattern, rounded boxy frame, ${STYLE}`,
  },
  {
    slug: 'fiveseven',
    prompt: `A CS2 Five-SeveN Hyper Beast pistol in angled view, beige tan body with colorful psychedelic monster face graphic, ${STYLE}`,
  },
  {
    slug: 'scatter-case',
    prompt: `A CS2 weapon case crate floating, brilliant brushed golden metallic finish with chunky black metal lock and reinforced hinges, deep matte black void background, soft radial vignette, cinematic studio rim lighting, NO glowing halo around the case, NO bright background, NO text NO logo, photoreal 8K detailed product render, square 1:1 composition`,
  },
  {
    slug: 'multiplier-crate',
    prompt: `A CS2 sticker capsule, emerald-green prismatic crystalline gemstone finish with subtle facets, dark metallic golden trim, deep matte black void background, soft radial vignette, cinematic studio rim lighting, NO glowing halo, NO neon, NO text NO numbers NO UI, photoreal 8K detailed product render, square 1:1 composition`,
  },
];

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
