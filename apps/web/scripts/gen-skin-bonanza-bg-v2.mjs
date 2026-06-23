#!/usr/bin/env node
// Mirage rooftop sunset — warm bright atmospheric backdrop. Goal: replace the
// dark vault with a lit, evocative CS2 scene that still keeps room for symbols
// without competing.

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

const SCENES = [
  {
    slug: 'mirage-sunset',
    prompt: `A cinematic Moroccan-inspired rooftop terrace at golden hour, warm honey-gold sandstone walls and arches bathed in amber sunset light, distant blurred minaret and palm tree silhouettes in soft bokeh, deep teal twilight sky with subtle orange clouds, dramatic warm volumetric sun rays cutting across the scene, dust particles floating in light beams, no people, no weapons, no text, no logos, cinematic 16:9 ultra-wide composition, photoreal 8K 3D render, premium video game key art atmosphere, center area slightly darkened and softened for content overlay, soft vignette around frame edges, warm but moody`,
  },
];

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
      guidance_scale: 3.5,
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

for (const sc of SCENES) {
  const outPath = path.join(OUT_DIR, `${sc.slug}.jpg`);
  process.stdout.write(`→ ${sc.slug} ... `);
  try {
    const url = await falGenerate(sc.prompt);
    await downloadImage(url, outPath);
    console.log('ok');
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
  }
}
console.log('\nDone.');
