#!/usr/bin/env node
// Skin Bonanza atmospheric backdrops — Fal.ai flux/pro for higher quality.
// We generate 3 candidate scenes; pick the one that lands best, deploy as
// /games/skin-bonanza/backgrounds/<slug>.jpg.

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

// Atmospheric, dramatic, but NOT busy in the center — must leave room for
// a 6×5 game grid overlay without competing visually. Bokeh + parallax depth
// so foreground content reads cleanly. No people, no UI, no text.
const SCENES = [
  {
    slug: 'vault-lounge',
    prompt: `An opulent dark gentlemen's vault lounge interior, polished obsidian floor reflections, glowing emerald-green warm pendant lamps, floating golden case crates and CS2 knife silhouettes hovering in deep bokeh, dramatic side lighting with volumetric god rays, deep amber and emerald dual-tone palette, swirling dust particles in light beams, dark luxury atmosphere, no people no text no logos, cinematic 16:9 ultra-wide, photoreal 8K 3D render, premium key art background, center area kept clean and slightly darkened for content overlay, dark vignette around frame edges`,
  },
  {
    slug: 'dust2-sunset',
    prompt: `A cinematic desert sunset over a tactical urban warzone backdrop reminiscent of Dust2 architecture, sandstone walls bathed in golden hour amber light, dramatic long shadows, volumetric sun rays piercing through arches, distant blurred site silhouettes in deep bokeh depth of field, warm orange-gold-emerald palette with deep teal sky, swirling sand particles, no people no weapons no text no logos, cinematic 16:9 ultra-wide, photoreal 8K 3D render, premium video game key art atmosphere, center area kept softer and slightly darkened for content overlay, dark vignette around frame edges`,
  },
  {
    slug: 'cyber-arena',
    prompt: `A dark cinematic esports tournament arena backdrop, deep emerald and electric blue volumetric stage lighting, hovering holographic data panels and bokeh light particles in background depth, polished black floor with vivid color reflections, dramatic god rays from above, dual-tone emerald and amber accent lighting, swirling digital particles, no people no UI no text no logos, cinematic 16:9 ultra-wide, photoreal 8K 3D render, premium broadcast aesthetic, center area kept dimmed and clean for content overlay, dark vignette around frame edges`,
  },
];

async function falGenerate(prompt) {
  // Use flux/dev for higher-quality atmospheric backdrops with longer inference.
  const endpoint = 'https://queue.fal.run/fal-ai/flux/dev';
  const submit = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      image_size: 'landscape_16_9',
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
    if (data.status === 'FAILED') throw new Error('fal request failed');
  }
  if (!result?.images?.[0]?.url) throw new Error('no image url returned');
  return { url: result.images[0].url, endpoint };
}

async function downloadImage(url, outPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(outPath, buf);
}

const ONLY = process.argv.slice(2);
const targets = ONLY.length > 0 ? SCENES.filter((s) => ONLY.includes(s.slug)) : SCENES;

await mkdir(OUT_DIR, { recursive: true });

for (const sc of targets) {
  const outPath = path.join(OUT_DIR, `${sc.slug}.jpg`);
  if (existsSync(outPath) && !ONLY.includes(sc.slug)) {
    console.log(`✓ skip ${sc.slug} (exists)`);
    continue;
  }
  process.stdout.write(`→ ${sc.slug} ... `);
  try {
    const { url } = await falGenerate(sc.prompt);
    await downloadImage(url, outPath);
    console.log('ok');
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
  }
}

console.log('\nDone. Out:', OUT_DIR);
