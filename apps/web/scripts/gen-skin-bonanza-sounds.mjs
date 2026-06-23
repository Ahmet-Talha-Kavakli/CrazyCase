#!/usr/bin/env node
// Skin Bonanza sound effect generator using ElevenLabs Sound Effects API.
// Output: apps/web/public/games/skin-bonanza/sounds/<slug>.mp3

import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'games', 'skin-bonanza', 'sounds');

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
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('ELEVENLABS_API_KEY not set'); process.exit(1); }

// Each SFX: slug, duration (s), text prompt.
// Notes:
//  - ElevenLabs SFX is best for short, punchy, single-event sounds.
//  - duration_seconds: 0.5-22. We aim short for snappy slot feel.
//  - Looping music is generated as a single ~10-15s loop the client repeats.
const SFX = [
  // Core spin loop
  { slug: 'spin-start', dur: 1.2, prompt: 'Short crisp whoosh swoosh sound effect of casino slot machine reels starting to spin, tactile tic-tac mechanical clicks, premium polished audio, no music' },
  { slug: 'reel-land', dur: 0.5, prompt: 'Short single thud landing impact of a heavy game tile dropping into place, deep low-mid frequency, satisfying tactile feedback, premium casino slot, no reverb tail' },
  // Symbol pops — 4 variants for randomization
  { slug: 'pop-1', dur: 0.5, prompt: 'Quick crystalline shatter pop, glass particle burst, bright high-frequency sparkle, premium video game item destruction sound, very short' },
  { slug: 'pop-2', dur: 0.5, prompt: 'Short magical chime pop with sparkle tail, rising pitch ding, premium video game pickup reward sound, very short snappy' },
  { slug: 'pop-3', dur: 0.5, prompt: 'Short bubble pop crystal break sound effect, mid-frequency wet pop with sparkle decay, premium game sfx, very short' },
  { slug: 'pop-4', dur: 0.5, prompt: 'Short coin chime ding sound, satisfying treasure pickup sound effect, bright metallic ring, very short snappy game sfx' },
  // Cascade/tumble
  { slug: 'cascade', dur: 1.5, prompt: 'Cascade of small game tiles tumbling down a chute, rapid sequence of light thuds and crystalline tings, satisfying chain reaction sound, premium casino slot machine' },
  // Win tiers
  { slug: 'win-small', dur: 1.0, prompt: 'Soft pleasant casino win chime with single bell ring and sparkle decay, mild celebration, premium polished audio' },
  { slug: 'win-medium', dur: 1.8, prompt: 'Casino medium win celebration with chimes ascending, brass swell, coins ringing, polished premium audio' },
  { slug: 'win-big', dur: 3.0, prompt: 'Big win casino celebration with triumphant brass fanfare, ascending chimes, coin shower, applause swelling, premium polished audio' },
  { slug: 'win-mega', dur: 4.0, prompt: 'Massive mega win casino jackpot celebration, full orchestral fanfare with brass and strings, crowd cheering wildly, coin avalanche, fireworks, premium polished audio' },
  // Multiplier
  { slug: 'multiplier-drop', dur: 0.8, prompt: 'Object falling from above with whistling descent, ending in heavy thud and sparkle, magical power-up landing, premium game sfx' },
  { slug: 'multiplier-active', dur: 0.7, prompt: 'Magical power-up activation chime, energy charging pulse, bright crystalline ring, premium game sfx' },
  // Free spins
  { slug: 'fs-trigger', dur: 4.5, prompt: 'Epic free spins bonus trigger celebration, crowd cheering, triumphant brass fanfare, magical sparkles ascending, anticipation build, premium casino bonus reveal' },
  { slug: 'fs-ambient', dur: 12.0, prompt: 'Hypnotic looping background music for casino slot bonus round, mid-tempo electronic groove with epic drums, ascending chord progression, no vocals, suitable for seamless loop' },
  // UI
  { slug: 'click', dur: 0.5, prompt: 'Short crisp button click UI sound, premium tactile mechanical feel, no reverb' },
  { slug: 'toggle', dur: 0.5, prompt: 'Short UI toggle switch click with subtle chime, premium tactile feedback' },
  // Background loop (base game)
  { slug: 'bgm-base', dur: 15.0, prompt: 'Atmospheric ambient casino slot background music loop, mid-tempo electronic groove, subtle anticipation, no vocals, mysterious and engaging, suitable for seamless loop' },
];

async function genSFX(prompt, duration) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: prompt,
      duration_seconds: duration,
      prompt_influence: 0.5,
    }),
  });
  if (!res.ok) throw new Error(`elevenlabs ${res.status} ${await res.text()}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return buf;
}

const ONLY = process.argv.slice(2);
const targets = ONLY.length > 0 ? SFX.filter((s) => ONLY.includes(s.slug)) : SFX;

await mkdir(OUT_DIR, { recursive: true });

for (const fx of targets) {
  const outPath = path.join(OUT_DIR, `${fx.slug}.mp3`);
  if (existsSync(outPath) && !ONLY.includes(fx.slug)) {
    console.log(`✓ skip ${fx.slug} (exists)`);
    continue;
  }
  process.stdout.write(`→ ${fx.slug} (${fx.dur}s) ... `);
  try {
    const buf = await genSFX(fx.prompt, fx.dur);
    await writeFile(outPath, buf);
    console.log(`ok (${(buf.length / 1024).toFixed(0)}KB)`);
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
  }
}

console.log('\nDone. Out:', OUT_DIR);
