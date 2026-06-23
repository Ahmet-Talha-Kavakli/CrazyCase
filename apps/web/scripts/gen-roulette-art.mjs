#!/usr/bin/env node
// Roulette hero + win/loss backdrops.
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
    slug: 'roulette-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark casino royale scene: a luxurious spinning roulette wheel mid-rotation with motion blur on the right side, scattered glowing red and black casino chips stacked in towers on the left, hot crimson red vs deep obsidian dual-tone lighting meeting at a central white-hot focal beam, smoke and dust particles, golden chip edges glinting, deep velvet backdrop, no people, no text, no letters, no numbers, no logos, ultra-wide cinematic shot, photoreal 3D render, premium roulette key art, Stake/Roobet quality',
  },
  {
    slug: 'roulette-win',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic triumphant casino moment: a glowing pile of gold casino chips erupting upward with golden god rays cascading downward, scattered chips and golden confetti pieces frozen mid-air, soft warm amber and gold rim lighting, dark obsidian velvet backdrop with bright gold focal point, no text, no letters, no logos, ultra-wide cinematic shot, photoreal 3D render, premium roulette jackpot aesthetic',
  },
  {
    slug: 'roulette-loss',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic somber casino moment: a single dim red chip falling diagonally through swirling dark smoke, deep crimson red shadows and cold steel grey lighting, faint red ember sparks scattered, dramatic vignette, dark obsidian velvet backdrop with cold rim, no text, no letters, no logos, ultra-wide cinematic shot, photoreal 3D render, premium roulette defeat aesthetic',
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
