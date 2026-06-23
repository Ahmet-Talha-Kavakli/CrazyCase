#!/usr/bin/env node
// Wallet payment-method card art for the hellcs2-style "Filling up the balance"
// screen. Generates 1:1 brand-themed tiles + the 3D promo banner.
// Output: apps/web/public/scenes/wallet-pm-<slug>.jpg
//
// Usage: cd apps/web && node scripts/gen-wallet-payment-methods.mjs [slug...]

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
  // 9 payment-method tiles (1:1)
  {
    slug: 'wallet-pm-card',
    aspect: 'square_hd',
    prompt:
      'A premium glowing credit card floating diagonally in mid-air, metallic chrome and obsidian black surface with subtle holographic rainbow shimmer on the chip, soft cool blue rim lighting, dark gradient backdrop, no text, no logos, no numbers, photoreal 3D render, centred product shot, banking and payments aesthetic',
  },
  {
    slug: 'wallet-pm-crypto',
    aspect: 'square_hd',
    prompt:
      'A pile of generic glossy 3D cryptocurrency coins in metallic gold, silver and bronze stacked and floating around each other, faint orange and blue rim lighting, dark obsidian backdrop, no text, no letters, no logos, no symbols, photoreal 3D render, centred premium product shot, crypto wealth aesthetic',
  },
  {
    slug: 'wallet-pm-ewallet',
    aspect: 'square_hd',
    prompt:
      'A sleek smartphone floating diagonally in mid-air with a glowing tap-to-pay payment ring of light emanating from its top edge, soft purple and teal rim lighting on metallic phone body, dark gradient backdrop, no text, no logos, no app icons visible, photoreal 3D render, centred premium product shot, mobile wallet aesthetic',
  },
  {
    slug: 'wallet-pm-skins',
    aspect: 'square_hd',
    prompt:
      'A CS2-style curved karambit knife with an emerald-green blade and black tactical handle floating diagonally over a stack of golden coins, dramatic green god rays, sparks, dark obsidian backdrop, no text, no logos, photoreal 3D render, centred premium product shot, skin trading aesthetic',
  },
  {
    slug: 'wallet-pm-giftcard',
    aspect: 'square_hd',
    prompt:
      'A premium gift card with a glossy purple-to-magenta gradient surface and gold foil edge floating diagonally in mid-air, faint pink and gold rim lighting, sparkles around it, dark gradient backdrop, no text, no logos, no barcode, photoreal 3D render, centred premium product shot, gift card aesthetic',
  },
  {
    slug: 'wallet-pm-marketplace',
    aspect: 'square_hd',
    prompt:
      'A stylised 3D shopping basket made of glowing orange and white neon outlines floating above a small platform, soft warm orange glow, dark backdrop, no text, no logos, photoreal 3D render, centred premium product shot, marketplace voucher aesthetic',
  },
  {
    slug: 'wallet-pm-regional',
    aspect: 'square_hd',
    prompt:
      'A glowing teal-cyan banking icon shaped like an abstract stylised bank building with columns made of light, soft cyan rim lighting, dark obsidian backdrop, no text, no logos, no flag, photoreal 3D render, centred premium product shot, regional payment method aesthetic',
  },
  {
    slug: 'wallet-pm-paypal',
    aspect: 'square_hd',
    prompt:
      'A glowing blue digital payment shield icon floating in mid-air with cascading blue light particles, deep navy and electric blue rim lighting, dark obsidian backdrop, no text, no logos, no letters, photoreal 3D render, centred premium product shot, online payment aesthetic',
  },
  {
    slug: 'wallet-pm-premium',
    aspect: 'square_hd',
    prompt:
      'A large faceted purple-violet diamond gem floating in mid-air, intense violet inner glow and external god rays, sparkles, dark obsidian backdrop, no text, no logos, photoreal 3D render, centred premium product shot, premium VIP tier aesthetic',
  },

  // Promo banner (wide)
  {
    slug: 'wallet-promo-banner',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic still life of glossy stylised 3D green hundred-dollar bills fanned out and floating mid-air, with a glowing percentage badge made of light hovering over them, scattered green light particles, soft emerald rim lighting, dark gradient backdrop with subtle vignette, no text, no letters, no numbers, no logos, photoreal 3D render, premium promo bonus key art',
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
      negative_prompt: 'text, letters, numbers, logos, brand names, watermark, ui buttons, dialog box, hands, fingers, blurry, low quality, deformed',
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
