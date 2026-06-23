#!/usr/bin/env node
// Skin Bonanza symbol set v4 — TRANSPARENT BACKGROUND, NO NEON, disciplined
// product renders. Uses fal-ai/bria/background-remove after flux/dev render
// to guarantee clean transparent PNG output.
//
// Output: apps/web/public/games/skin-bonanza/symbols-v4/<slug>.png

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

// Disciplined style — natural soft lighting, NO neon, NO halo, NO aura.
const STYLE = `
ultra-detailed photoreal CS2 weapon skin in-game inspect screen pose,
soft natural three-point studio lighting key-fill-rim,
isolated weapon object centered with even margin against pure plain matte light gray background,
crisp tack-sharp focus on the weapon, shallow depth of field,
realistic materials and PBR rendering,
ABSOLUTELY NO neon glow, NO colored halo around object, NO holographic effect, NO aura, NO rim glow color,
NO text, NO numbers, NO watermark, NO logo, NO UI, NO scene background,
no environment, no people, no other objects, just the weapon,
8K product photography quality, square 1:1
`.trim().replace(/\s+/g, ' ');

const SYMBOLS = [
  {
    slug: 'karambit',
    prompt: `A CS2 Karambit Doppler knife held vertical with curved hooked blade pointing upward, deep sapphire-blue and ruby-red gradient blade pattern, polished golden ringed handle, ${STYLE}`,
  },
  {
    slug: 'awp',
    prompt: `A CS2 AWP Dragon Lore sniper rifle horizontal side-view, dark forest-green body with intricate golden dragon engraving across the receiver, prominent black scope on top, ${STYLE}`,
  },
  {
    slug: 'ak47',
    prompt: `A CS2 AK-47 Redline assault rifle horizontal side-view, matte black polymer body with a single red racing stripe running along the side, banana-curved magazine clearly visible, wooden stock, ${STYLE}`,
  },
  {
    slug: 'm4a4',
    prompt: `A CS2 M4A4 Asiimov assault rifle horizontal side-view, white and orange futuristic camo graphic, straight magazine, sleek modern silhouette, ${STYLE}`,
  },
  {
    slug: 'deagle',
    prompt: `A CS2 Desert Eagle Blaze pistol three-quarter angle right-side view, chrome silver body with bright orange flame blaze pattern, massive chunky handgun, ${STYLE}`,
  },
  {
    slug: 'usps',
    prompt: `A CS2 USP-S Orion pistol three-quarter angle right-side view with attached suppressor barrel, matte black tactical body with subtle blue and white star pattern, ${STYLE}`,
  },
  {
    slug: 'glock',
    prompt: `A CS2 Glock-18 Water Elemental pistol three-quarter angle right-side view, deep navy blue body with cyan and white water flowing pattern, matte polymer finish absolutely no glow no neon, ${STYLE}`,
  },
  {
    slug: 'p250',
    prompt: `A CS2 P250 Mehndi pistol three-quarter angle right-side view, deep red body with intricate cream-white ornate mandala henna pattern, ${STYLE}`,
  },
  {
    slug: 'fiveseven',
    prompt: `A CS2 Five-SeveN Copper Galaxy pistol three-quarter angle right-side view, tan beige body with warm copper and bronze metallic gradient finish, ${STYLE}`,
  },
  {
    slug: 'scatter-case',
    prompt: `A CS2 weapon case crate sitting upright facing camera, brushed golden metallic finish with chunky black metal lock and reinforced hinges, isolated on pure plain matte light gray background, soft natural three-point studio lighting, NO glow halo, NO aura, NO neon, NO text NO logo, photoreal 8K product photography, square 1:1`,
  },
  {
    slug: 'multiplier-crate',
    prompt: `A CS2 sticker capsule small cylindrical container, polished emerald-green prismatic crystalline finish with subtle facets, dark metallic golden trim and seam, isolated on pure plain matte light gray background, soft natural three-point studio lighting, NO glow halo, NO aura, NO neon, NO text NO numbers, photoreal 8K product photography, square 1:1`,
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

// Remove background via Bria background-removal model on Fal.ai
async function removeBg(imageUrl) {
  const submit = await fetch('https://queue.fal.run/fal-ai/bria/background/remove', {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ image_url: imageUrl }),
  });
  if (!submit.ok) {
    // Fallback: try birefnet
    const submit2 = await fetch('https://queue.fal.run/fal-ai/birefnet', {
      method: 'POST',
      headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: imageUrl }),
    });
    if (!submit2.ok) throw new Error(`bg-remove ${submit2.status} ${await submit2.text()}`);
    const { request_id } = await submit2.json();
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
  const { request_id } = await submit.json();
  let result;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await fetch(`https://queue.fal.run/fal-ai/bria/requests/${request_id}/status`, {
      headers: { Authorization: `Key ${FAL_KEY}` },
    });
    const data = await status.json();
    if (data.status === 'COMPLETED') {
      const res = await fetch(`https://queue.fal.run/fal-ai/bria/requests/${request_id}`, {
        headers: { Authorization: `Key ${FAL_KEY}` },
      });
      result = await res.json();
      break;
    }
    if (data.status === 'FAILED') throw new Error('bria failed');
  }
  return result?.image?.url ?? null;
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
    const raw = await falGenerate(sym.prompt);
    process.stdout.write('gen-ok, bg-remove... ');
    const cleaned = await removeBg(raw);
    if (cleaned) {
      await downloadImage(cleaned, outPath);
      console.log('transparent ok');
    } else {
      // fallback: keep raw
      await downloadImage(raw, outPath);
      console.log('raw (no bg removal)');
    }
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
  }
}

console.log('\nDone. Out:', OUT_DIR);
