/**
 * One-shot generator: produces 4 Fal.ai images for the /raffles page and saves
 * them under apps/web/public/scenes/raffles/. Re-running overwrites files.
 *
 * Usage:  pnpm tsx scripts/generate-raffle-scenes.mts
 *
 * Requires FAL_API_KEY in env (we source apps/web/.env.local automatically).
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { falProvider } from '../packages/ai/src/index.ts';

// Hand-source apps/web/.env.local so we don't need dotenv as a dep.
const envPath = resolve(process.cwd(), 'apps/web/.env.local');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && !process.env[m[1]!]) process.env[m[1]!] = m[2]!.replace(/^"(.*)"$/, '$1');
  }
}

const OUT_DIR = resolve(process.cwd(), 'apps/web/public/scenes/raffles');

const SCENES = [
  {
    file: 'raffle-jackpot-hero.jpg',
    aspectRatio: '16:9' as const,
    model: 'pro' as const,
    prompt: `Cinematic hero scene for a CS2 skin gambling weekly jackpot raffle. \
Floating premium Counter-Strike 2 weapon skins (AK-47, AWP, Karambit knife) arranged in a circular halo, \
glowing emerald green and gold particles swirling between them, deep obsidian black background, \
soft volumetric god rays from above, luxury auction-house aesthetic, dramatic chiaroscuro lighting, \
ultra-detailed metallic surfaces, 8k photoreal cinematic render, no text, no logos, no UI elements`,
    negativePrompt: 'text, watermark, logo, UI, low quality, blurry, casino chips, playing cards',
  },
  {
    file: 'raffle-daily-drop.jpg',
    aspectRatio: '16:9' as const,
    model: 'pro' as const,
    prompt: `Cinematic close-up of a single ornate gift crate floating mid-air, slowly cracking open from the top, \
emerald-green light bursting from inside, small particles floating upward, dark obsidian background with subtle gradient, \
soft cinematic rim-light, premium loot-box aesthetic inspired by high-end gaming UI, \
hyperrealistic textures on the wooden+metal crate, 8k product photography lighting, no text`,
    negativePrompt: 'text, watermark, logo, UI elements, low quality, cartoon, playing cards',
  },
  {
    file: 'raffle-tier-rookie.jpg',
    aspectRatio: '1:1' as const,
    model: 'dev' as const,
    prompt: `Premium hexagonal medallion badge floating in dark space, brushed bronze metal with subtle blue accents, \
geometric crystalline structure inside, soft glow, minimalist luxury game-tier emblem, \
top-down centered composition, deep black background, soft rim light, photoreal product render, no text`,
    negativePrompt: 'text, letters, numbers, watermark, low quality, busy',
  },
  {
    file: 'raffle-tier-pro.jpg',
    aspectRatio: '1:1' as const,
    model: 'dev' as const,
    prompt: `Premium hexagonal medallion badge floating in dark space, polished platinum silver metal with cyan-emerald accents, \
geometric crystalline structure inside with more facets than bronze tier, soft inner glow, \
minimalist luxury game-tier emblem, top-down centered composition, deep black background, photoreal product render, no text`,
    negativePrompt: 'text, letters, numbers, watermark, low quality, busy',
  },
  {
    file: 'raffle-tier-legend.jpg',
    aspectRatio: '1:1' as const,
    model: 'dev' as const,
    prompt: `Premium hexagonal medallion badge floating in dark space, lustrous gold metal with intense emerald-green glow at the center, \
intricate crystalline diamond core radiating light beams, ornate facets, royal luxury aesthetic, \
top-down centered composition, deep black background with soft volumetric light, ultra-detailed photoreal render, no text`,
    negativePrompt: 'text, letters, numbers, watermark, low quality, busy',
  },
];

async function downloadToFile(url: string, dest: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed ${res.status} for ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dest, buf);
}

async function main(): Promise<void> {
  console.log(`Generating ${SCENES.length} raffle scenes to ${OUT_DIR}\n`);

  for (const scene of SCENES) {
    const dest = resolve(OUT_DIR, scene.file);
    process.stdout.write(`  ⏳ ${scene.file} (${scene.model}, ${scene.aspectRatio}) ... `);
    const t0 = Date.now();
    try {
      const result = await falProvider.generateImage({
        prompt: scene.prompt,
        negativePrompt: scene.negativePrompt,
        aspectRatio: scene.aspectRatio,
        model: scene.model,
      });
      const img = result.images[0];
      if (!img) throw new Error('No image returned');
      await downloadToFile(img.url, dest);
      const dt = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`✓  ${dt}s  (${img.width}x${img.height})`);
    } catch (err) {
      console.log(`✗  ${(err as Error).message}`);
      throw err;
    }
  }

  console.log(`\n✅ All ${SCENES.length} scenes saved.`);
}

main().catch((err) => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
