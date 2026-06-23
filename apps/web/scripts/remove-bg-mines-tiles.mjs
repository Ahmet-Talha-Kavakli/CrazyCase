#!/usr/bin/env node
// Remove dark backdrop from mines tile images using Fal.ai birefnet.
// In:  public/games/mines/tile-gold.jpg, tile-c4.jpg
// Out: public/games/mines/tile-gold.png, tile-c4.png (transparent)

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TILES_DIR = path.join(ROOT, 'public', 'games', 'mines');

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

// birefnet — state-of-the-art background removal, preserves fine edges.
const MODEL = 'https://queue.fal.run/fal-ai/birefnet';

const TARGETS = [
  { in: 'tile-gold.jpg', out: 'tile-gold.png' },
  { in: 'tile-c4.jpg',   out: 'tile-c4.png' },
];

async function submitJob(imageBuffer, filename) {
  // Step 1: upload image to Fal storage
  const uploadInit = await fetch('https://rest.alpha.fal.ai/storage/upload/initiate', {
    method: 'POST',
    headers: {
      'Authorization': `Key ${FAL_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file_name: filename, content_type: 'image/jpeg' }),
  });
  if (!uploadInit.ok) throw new Error(`upload init ${uploadInit.status}: ${await uploadInit.text()}`);
  const { upload_url, file_url } = await uploadInit.json();

  const upload = await fetch(upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/jpeg' },
    body: imageBuffer,
  });
  if (!upload.ok) throw new Error(`upload ${upload.status}: ${await upload.text()}`);

  // Step 2: submit birefnet job with uploaded URL
  const res = await fetch(MODEL, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${FAL_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ image_url: file_url }),
  });
  if (!res.ok) throw new Error(`submit ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.request_id) throw new Error('no request_id');
  return data.request_id;
}

async function pollResult(requestId, { timeoutMs = 90_000, intervalMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`https://queue.fal.run/fal-ai/birefnet/requests/${requestId}`, {
      headers: { 'Authorization': `Key ${FAL_KEY}` },
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { _raw: text }; }
    if (res.ok && data.image?.url) return data.image.url;
    if (res.status === 400 && typeof data.detail === 'string' && /still in progress/i.test(data.detail)) {
      await new Promise((r) => setTimeout(r, intervalMs));
      continue;
    }
    if (data.status === 'FAILED' || (data.error && !data.detail)) {
      throw new Error(`bg-remove failed: ${text}`);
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

async function processOne(target, idx, total) {
  const inPath = path.join(TILES_DIR, target.in);
  const outPath = path.join(TILES_DIR, target.out);
  console.log(`[${idx + 1}/${total}] ${target.in} → ${target.out}`);
  const buf = await readFile(inPath);
  const reqId = await submitJob(buf, target.in);
  console.log(`  request ${reqId}`);
  const url = await pollResult(reqId);
  const bytes = await downloadImage(url, outPath);
  console.log(`  saved ${path.relative(ROOT, outPath)} (${(bytes / 1024).toFixed(0)} KB)`);
}

(async () => {
  await Promise.all(TARGETS.map((t, i) => processOne(t, i, TARGETS.length).catch((err) => {
    console.error(`  ${t.in} failed:`, err.message);
  })));
  console.log('\nDone.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
