#!/usr/bin/env node
// Tower hero + safe/trap tile art.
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

const SCENES = [
  {
    slug: 'tower-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark ancient temple interior with a towering stone pyramid ascending into the distance, glowing amber torches illuminating each step, golden particles floating, deep obsidian shadows on the sides, dramatic spotlight from above casting long dramatic shadows, warm amber and emerald glow accents, no people, no text, no letters, no logos, ultra-wide cinematic shot, photoreal 3D render, premium tower climbing key art, Indiana Jones temple aesthetic, hellcase quality',
  },
  {
    slug: 'tower-tile-safe',
    aspect: 'square_hd',
    prompt:
      'A single glowing ancient stone platform tile floating dead-centre in mid-air, weathered marble surface with emerald-green glowing runes etched on it, soft warm emerald rim lighting, golden sparkles, intense centred glow, dark obsidian backdrop with subtle radial vignette, no text, no letters, no numbers, no logos, photoreal 3D render, centred premium product hero shot, safe ancient temple stepping stone aesthetic',
  },
  {
    slug: 'tower-tile-trap',
    aspect: 'square_hd',
    prompt:
      'A single broken ancient stone tile cracked open in the centre with crimson red glowing magma flowing through the crack, sharp obsidian spikes erupting from the gap, electric red sparks scattered around it, soft red rim lighting, deep crimson shadow on dark obsidian backdrop with subtle radial vignette, no text, no letters, no logos, photoreal 3D render, centred premium product hero shot, dangerous temple trap aesthetic',
  },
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
  await Promise.all(queue.map((s, i) => generateOne(s, i, queue.length).catch((err) => {
    console.error(`  ${s.slug} failed:`, err.message);
  })));
  console.log('\nDone.');
})().catch((err) => { console.error(err); process.exit(1); });
