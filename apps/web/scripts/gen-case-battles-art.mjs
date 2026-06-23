#!/usr/bin/env node
// Case Battles hero + mode tiles + empty state visuals via Fal.ai.
// Output: apps/web/public/scenes/case-battles-*.jpg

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
  // Hero — wide cinematic backdrop, focal point right side
  {
    slug: 'case-battles-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark battle arena from CS2 esports: two crossed glowing tactical swords clashing in the centre with sparks flying outward, two open weapon cases on either side spilling glowing knife skins in mid-air, electric emerald green vs crimson red dual-tone lighting battle between the two sides, smoke and dust particles frozen in motion, dramatic chiaroscuro with deep shadows on the left side fading to bright sparks on the right, deep obsidian backdrop, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium case-battle key art, hellcase quality',
  },

  // Mode chips — square 1:1, each its own brand colour
  {
    slug: 'case-battles-mode-classic',
    aspect: 'square_hd',
    prompt:
      'A single ornate stylised 3D vintage gold weapon case with brass hinges and laurel-engraved corners floating dead-centre in mid-air, warm amber glow radiating outward, golden sparkles, soft amber rim lighting, dark obsidian backdrop with subtle vignette, no text, no letters, no logos, photoreal 3D render, centred premium product shot, classic vintage casino aesthetic',
  },
  {
    slug: 'case-battles-mode-crazy',
    aspect: 'square_hd',
    prompt:
      'A single glowing 3D weapon case shattered into electric purple-magenta lightning bolts cracking outward in chaotic patterns, hot magenta and electric purple rim lighting, sparks flying everywhere, dramatic energy explosion frozen mid-motion, dark obsidian backdrop with subtle vignette, no text, no letters, no logos, photoreal 3D render, centred premium product shot, chaotic crazy energy aesthetic',
  },
  {
    slug: 'case-battles-mode-terminal',
    aspect: 'square_hd',
    prompt:
      'A single sleek 3D weapon case with a glowing red digital terminal display panel on the front and exposed circuit board patterns etched into the matte black surface, cool teal-cyan rim lighting accenting the red display, dark obsidian backdrop with subtle vignette, no text, no readable numbers, no letters, no logos, photoreal 3D render, centred premium product shot, hacker terminal cyberpunk aesthetic',
  },
  {
    slug: 'case-battles-mode-group',
    aspect: 'square_hd',
    prompt:
      'Three stylised 3D weapon cases huddled together in a tight triangular formation floating in mid-air, electric blue rim lighting connecting them with subtle energy beams, soft cyan rim lighting on metallic cases, dark obsidian backdrop with subtle vignette, no text, no letters, no logos, photoreal 3D render, centred premium product shot, team coordination aesthetic',
  },

  // Empty state — calm, inviting
  {
    slug: 'case-battles-empty',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark empty battle arena with two empty weapon pedestals facing each other in the centre, single warm amber spotlight from above casting long shadows, dust particles floating in the beam, no cases, no people, no text, deep obsidian and amber colour palette, dramatic chiaroscuro, no logos, ultra-wide cinematic shot, photoreal 3D render, premium empty arena waiting-for-action key art',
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
