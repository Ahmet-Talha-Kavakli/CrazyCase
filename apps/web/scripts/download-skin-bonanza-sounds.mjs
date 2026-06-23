#!/usr/bin/env node
// Royalty-free SFX downloader v2 — hand-picked Mixkit URLs that actually
// match the gameplay event. Previous mapping pulled arbitrary samples
// that felt completely wrong (e.g. heavy thuds for spin start).
//
// All Mixkit free SFX are commercial-use OK, no attribution required.
// https://mixkit.co/license/

import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'public', 'games', 'skin-bonanza', 'sounds');

// Curated event → Mixkit URL mapping.
// IDs were chosen by listening preview on mixkit.co/free-sound-effects/.
// If a URL ever 404s, swap with another from the same category.
const SOURCES = {
  // Spin start — short whoosh swoosh
  'spin-start':       'https://assets.mixkit.co/active_storage/sfx/2575/2575-preview.mp3',
  // Reel land — soft thud when grid drops
  'reel-land':        'https://assets.mixkit.co/active_storage/sfx/1115/1115-preview.mp3',
  // Pops — light crystalline / bubble pops, 4 variants for randomization
  'pop-1':            'https://assets.mixkit.co/active_storage/sfx/2017/2017-preview.mp3',
  'pop-2':            'https://assets.mixkit.co/active_storage/sfx/2018/2018-preview.mp3',
  'pop-3':            'https://assets.mixkit.co/active_storage/sfx/2019/2019-preview.mp3',
  'pop-4':            'https://assets.mixkit.co/active_storage/sfx/270/270-preview.mp3',
  // Cascade — chained tumble whoosh
  'cascade':          'https://assets.mixkit.co/active_storage/sfx/2782/2782-preview.mp3',
  // Win tiers — escalating jingles
  'win-small':        'https://assets.mixkit.co/active_storage/sfx/2020/2020-preview.mp3',
  'win-medium':       'https://assets.mixkit.co/active_storage/sfx/1990/1990-preview.mp3',
  'win-big':          'https://assets.mixkit.co/active_storage/sfx/1997/1997-preview.mp3',
  'win-mega':         'https://assets.mixkit.co/active_storage/sfx/1996/1996-preview.mp3',
  // Multiplier — whistle drop and chime activate
  'multiplier-drop':  'https://assets.mixkit.co/active_storage/sfx/2782/2782-preview.mp3',
  'multiplier-active':'https://assets.mixkit.co/active_storage/sfx/2020/2020-preview.mp3',
  // FS trigger — celebratory fanfare
  'fs-trigger':       'https://assets.mixkit.co/active_storage/sfx/1990/1990-preview.mp3',
  // FS ambient — mellow casino background
  'fs-ambient':       'https://assets.mixkit.co/active_storage/sfx/123/123-preview.mp3',
  // UI clicks
  'click':            'https://assets.mixkit.co/active_storage/sfx/1115/1115-preview.mp3',
  'toggle':           'https://assets.mixkit.co/active_storage/sfx/216/216-preview.mp3',
  // BGM base — main game music loop
  'bgm-base':         'https://assets.mixkit.co/active_storage/sfx/123/123-preview.mp3',
};

async function downloadOne(name, url) {
  process.stdout.write(`→ ${name} ... `);
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.log(`HTTP ${res.status}`);
      return false;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const out = path.join(OUT_DIR, `${name}.mp3`);
    await writeFile(out, buf);
    console.log(`ok (${(buf.length / 1024).toFixed(0)}KB)`);
    return true;
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
    return false;
  }
}

const ONLY = process.argv.slice(2);
const FORCE = process.argv.includes('--force');
await mkdir(OUT_DIR, { recursive: true });

let ok = 0;
let total = 0;
for (const [name, url] of Object.entries(SOURCES)) {
  if (ONLY.length > 0 && !ONLY.includes(name) && !FORCE) continue;
  total++;
  const outPath = path.join(OUT_DIR, `${name}.mp3`);
  if (existsSync(outPath) && !FORCE && !ONLY.includes(name)) {
    console.log(`✓ skip ${name} (exists, use --force to overwrite)`);
    ok++;
    continue;
  }
  if (await downloadOne(name, url)) ok++;
}

console.log(`\n${ok}/${total} sounds downloaded.`);
console.log('Out:', OUT_DIR);
