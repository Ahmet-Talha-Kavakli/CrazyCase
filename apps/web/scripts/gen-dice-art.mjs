#!/usr/bin/env node
// Dice: hero + 6 face renders.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'scenes');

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

// Pip layouts for each face — described verbally so Flux gets them right.
const PIP_LAYOUT = {
  1: 'a single white dot pip in the exact centre',
  2: 'two white dot pips on the diagonal: top-left and bottom-right',
  3: 'three white dot pips on the diagonal: top-left, centre, and bottom-right',
  4: 'four white dot pips at the four corners: top-left, top-right, bottom-left, bottom-right',
  5: 'five white dot pips at the four corners plus one in the centre',
  6: 'six white dot pips in two vertical columns of three: left side has three pips, right side has three pips',
};

const FACE_PROMPT = (n) => (
  `A single large 3D casino dice cube floating dead-centre in mid-air, photographed from a clean front-facing camera angle showing only ONE face directly to the viewer, polished obsidian black surface with subtle emerald green rim lighting, the visible front face shows ${PIP_LAYOUT[n]}, raised glowing emerald-green carved dot pips, soft warm rim lighting, slight 3D perspective barely showing edges, dark obsidian backdrop with subtle radial vignette, no text, no numbers, no letters, no logos, just pip dots, photoreal 3D render, centred premium product hero shot, casino quality dice`
);

const SCENES = [
  {
    slug: 'dice-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark casino scene: two large 3D obsidian-black casino dice cubes with glowing emerald green pip dots tumbling and clashing in mid-air, sparks and dust particles frozen in motion between them, dramatic dual-tone lighting with deep emerald green and warm amber rim lights, motion blur on the dice edges, smoke swirling, deep velvet backdrop, no text, no letters, no numbers, no logos, ultra-wide cinematic shot, photoreal 3D render, premium dice duel key art, hellcase quality',
  },
  { slug: 'dice-face-1', aspect: 'square_hd', prompt: FACE_PROMPT(1) },
  { slug: 'dice-face-2', aspect: 'square_hd', prompt: FACE_PROMPT(2) },
  { slug: 'dice-face-3', aspect: 'square_hd', prompt: FACE_PROMPT(3) },
  { slug: 'dice-face-4', aspect: 'square_hd', prompt: FACE_PROMPT(4) },
  { slug: 'dice-face-5', aspect: 'square_hd', prompt: FACE_PROMPT(5) },
  { slug: 'dice-face-6', aspect: 'square_hd', prompt: FACE_PROMPT(6) },
];

const FAL_BASE = 'https://queue.fal.run/fal-ai/flux/schnell';

async function submitJob(prompt, aspect) {
  const res = await fetch(FAL_BASE, {
    method: 'POST',
    headers: { 'Authorization': `Key ${FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      negative_prompt: 'text, letters, numbers, words, logos, brand names, watermark, signature, ui buttons, dialog box, hands, fingers, blurry, low quality, deformed, cartoon, anime, flat illustration',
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
      await new Promise((r) => setTimeout(r, intervalMs)); continue;
    }
    if (data.status === 'FAILED' || (data.error && !data.detail)) throw new Error(`generation failed: ${text}`);
    if (!res.ok && res.status !== 400) throw new Error(`poll ${res.status}: ${text}`);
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
  const queue = filter.length > 0 ? SCENES.filter((s) => filter.includes(s.slug)) : SCENES;
  const BATCH = 3;
  for (let i = 0; i < queue.length; i += BATCH) {
    const slice = queue.slice(i, i + BATCH);
    await Promise.all(slice.map((s, j) => generateOne(s, i + j, queue.length).catch((err) => {
      console.error(`  ${s.slug} failed:`, err.message);
    })));
  }
  console.log('\nDone.');
})().catch((err) => { console.error(err); process.exit(1); });
