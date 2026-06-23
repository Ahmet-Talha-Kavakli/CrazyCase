#!/usr/bin/env node
// Coinflip art pack: hero + T/CT coins + empty state + win/lose backdrops.
// Output: apps/web/public/scenes/coinflip-*.jpg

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
if (!FAL_KEY) {
  console.error('FAL_API_KEY not set');
  process.exit(1);
}

const SCENES = [
  // Hero — cinematic backdrop, two glowing coins clashing
  {
    slug: 'coinflip-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark CS2 esports arena: a glowing burnt-orange metallic coin on the left and a glowing electric-blue metallic coin on the right, both spinning in mid-air, dramatic sparks and energy beams flying between them as they collide in the centre, dual-tone lighting (orange left vs blue right) meeting in white-hot centre clash, smoke and dust particles, deep obsidian backdrop, no text, no letters, no logos, no symbols, ultra-wide cinematic shot, photoreal 3D render, premium coinflip duel key art, hellcase quality',
  },

  // T side coin — square, orange/copper metallic
  {
    slug: 'coinflip-coin-t',
    aspect: 'square_hd',
    prompt:
      'A single large 3D metallic coin standing upright vertical facing the camera, made of polished burnt-orange copper metal with a subtle radial sunburst engraving pattern on its face, completely smooth no readable text, no letters, no numbers, soft warm amber rim lighting, intense centred glow, deep obsidian backdrop with subtle radial vignette, no logos, photoreal 3D render, centred premium product hero shot, hellcase quality',
  },

  // CT side coin — square, blue/steel metallic
  {
    slug: 'coinflip-coin-ct',
    aspect: 'square_hd',
    prompt:
      'A single large 3D metallic coin standing upright vertical facing the camera, made of polished steel-blue chrome metal with a subtle radial geometric engraving pattern on its face, completely smooth no readable text, no letters, no numbers, soft cool cyan-blue rim lighting, intense centred glow, deep obsidian backdrop with subtle radial vignette, no logos, photoreal 3D render, centred premium product hero shot, hellcase quality',
  },

  // Empty state — calm, inviting empty arena
  {
    slug: 'coinflip-empty',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark coliseum arena with two empty pedestals facing each other in the centre, single warm amber spotlight from above casting long shadows, dust particles in the beam, anticipation atmosphere, no coins, no people, no text, no logos, deep obsidian and amber colour palette, dramatic chiaroscuro, photoreal 3D render, premium empty-arena waiting-for-action backdrop',
  },

  // Win backdrop — triumph
  {
    slug: 'coinflip-win',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic triumphant moment: a glowing victorious coin rising in the centre with golden god rays cascading downward, scattered gold sparkles and confetti pieces frozen mid-air, soft warm gold and amber rim lighting, dark obsidian backdrop with bright gold focal point, no text, no letters, no logos, ultra-wide cinematic shot, photoreal 3D render, premium victory key art, casino jackpot aesthetic',
  },

  // Loss backdrop — defeat
  {
    slug: 'coinflip-loss',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic somber defeat moment: a single dim coin falling diagonally through swirling dark blue smoke, deep cool indigo and steel-grey lighting, faint blue ember sparks scattered, dramatic shadows, deep obsidian backdrop with subtle cold-blue rim, no text, no letters, no logos, ultra-wide cinematic shot, photoreal 3D render, premium defeat key art',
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
  const BATCH = 3;
  for (let i = 0; i < queue.length; i += BATCH) {
    const slice = queue.slice(i, i + BATCH);
    await Promise.all(slice.map((s, j) => generateOne(s, i + j, queue.length).catch((err) => {
      console.error(`  ${s.slug} failed:`, err.message);
    })));
  }
  console.log('\nDone.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
