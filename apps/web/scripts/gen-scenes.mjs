#!/usr/bin/env node
// Generic AI scene generator — reuses the same Fal.ai flux/schnell pipeline
// as gen-game-tiles.mjs, but takes an inline scene deck and writes to
// public/scenes/<slug>.jpg.
//
// Usage:  cd apps/web && node scripts/gen-scenes.mjs           # generates all
//         cd apps/web && node scripts/gen-scenes.mjs slug1 slug2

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

// ---- Scene deck ----------------------------------------------------------
// Each scene has its own style hook because scenes are bigger / different
// aspect ratios from the tiles.
const SCENES = [
  {
    slug: 'arena-backdrop',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark gladiator arena with two glowing weapon cases facing off on a stone pedestal, electric sparks flying between them, dramatic spotlight from above, smoke at the floor, deep blue and red ambient lighting, no people, no text, ultra-wide shot, photoreal 3D render, premium video game key art',
  },
  {
    slug: 'trophy-room',
    aspect: 'landscape_16_9',
    prompt:
      'An opulent vault interior with a massive golden trophy on a marble pedestal in the centre, golden coins scattered around, floating CS2 knife skins displayed on glowing wall mounts, warm amber lighting, lens flares, deep shadows, no people, photoreal 3D render, premium loot vault aesthetic',
  },
  {
    slug: 'rarity-covert-burst',
    aspect: 'square_hd',
    prompt:
      'A radial burst of red energy exploding outward from the centre, glowing red particles, smoke, lens flares, dark background, premium loot reveal moment, no objects, no text, abstract cinematic backdrop',
  },
  {
    slug: 'rarity-contraband-vault',
    aspect: 'square_hd',
    prompt:
      'Golden coins and amber sparks raining inside a luxury vault, warm amber glow, treasure room aesthetic, no objects in centre, abstract backdrop for a jackpot reveal moment, photoreal 3D render',
  },
  {
    slug: 'live-stage-banner',
    aspect: 'landscape_16_9',
    prompt:
      'A cyber esports stage with floating holographic stat panels, neon emerald and electric blue lighting, dark studio background, no people, wide shot, premium broadcast aesthetic, dramatic motion blur on edges',
  },
  // ---- Crash ------------------------------------------------------------
  {
    slug: 'crash-cockpit',
    aspect: 'landscape_16_9',
    prompt:
      'A dark dramatic stormy sky from inside a vintage airplane cockpit, lightning in the distance, dashboard glowing red, view of an exponential ascending curve drawn in light against the clouds, cinematic motion blur, no people, no text, premium aviation thriller aesthetic',
  },
  // ---- Per-rarity drop reveal backdrops (square so they centre nicely) --
  {
    slug: 'rarity-consumer',
    aspect: 'square_hd',
    prompt:
      'A soft cool grey misty backdrop with subtle silver particles drifting, minimal abstract texture, dark vignette around edges, premium product showcase background, no objects, no text',
  },
  {
    slug: 'rarity-milspec',
    aspect: 'square_hd',
    prompt:
      'Electric blue cyber energy field with faint hexagonal grid pattern, neon blue particles floating, dark background, premium tech product backdrop, no objects, abstract cinematic',
  },
  {
    slug: 'rarity-restricted',
    aspect: 'square_hd',
    prompt:
      'Royal purple smoke and magenta sparks swirling around a centre void, dark vignette, mystical violet energy field, no objects, premium product reveal backdrop, abstract cinematic',
  },
  {
    slug: 'rarity-classified',
    aspect: 'square_hd',
    prompt:
      'Vibrant pink and magenta light shafts radiating from centre, holographic neon haze, dark vignette around edges, abstract cinematic reveal backdrop, no objects, no text',
  },

  // ─── Rewards / Bonuses page ─────────────────────────────────────────
  {
    slug: 'bonus-hero-banner',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic luxury vault interior with golden coins raining down in slow motion, an ornate treasure chest open in the centre spilling jewels and CS2 knife skins, dramatic god-rays piercing through dust particles, deep amber and warm gold lighting with hints of emerald, marble and obsidian floor reflecting the light, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium loot reveal key art',
  },
  // 7 daily chests — escalating from humble wooden box to legendary gold chest
  {
    slug: 'bonus-chest-1',
    aspect: 'square_hd',
    prompt:
      'A small simple wooden treasure chest with a single emerald glow inside, closed but lid slightly ajar, dark studio backdrop with soft top-down spotlight, subtle green particles floating, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-2',
    aspect: 'square_hd',
    prompt:
      'A reinforced iron and wood treasure chest with bronze trim, glowing emerald light leaking from the seams, dark studio backdrop with green ambient glow, floating green sparkles, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-3',
    aspect: 'square_hd',
    prompt:
      'A silver-banded treasure chest with intricate engravings, opening slightly to reveal a bright cyan glow and a few silver coins on top, dark studio backdrop, cyan and silver ambient lighting, floating silver dust, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-4',
    aspect: 'square_hd',
    prompt:
      'A blue-jewelled treasure chest with sapphire gems embedded on its surface, half open spilling blue diamonds and silver coins, dramatic blue rim lighting, dark studio backdrop with deep blue glow, floating blue particles, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-5',
    aspect: 'square_hd',
    prompt:
      'A purple-velvet treasure chest with amethyst gems, lid wide open emitting a strong violet light beam upward, glowing purple coins and jewels overflowing, dramatic violet god rays, dark studio backdrop, floating magenta sparks, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-6',
    aspect: 'square_hd',
    prompt:
      'A premium pink and rose-gold treasure chest with diamond inlays, wide open with bright magenta light explosion shooting upward, gold coins and pink diamonds raining outward, dramatic pink god rays, dark studio backdrop, lots of floating sparkles, no text, photoreal 3D render, centred product shot',
  },
  {
    slug: 'bonus-chest-7',
    aspect: 'square_hd',
    prompt:
      'A massive legendary solid gold treasure chest with intricate filigree, gemstone-encrusted lock, wide open with an enormous beam of golden light shooting toward the sky, mountains of gold coins, rubies and emeralds overflowing in every direction, intense lens flares, dark cinematic backdrop, swirling gold dust, no text, photoreal 3D render, the most epic legendary loot reveal, centred product shot',
  },

  // 10 VIP tier badges — distinct material per tier
  {
    slug: 'vip-bronze',
    aspect: 'square_hd',
    prompt:
      'A polished bronze medallion with a laurel wreath engraving, hanging on a dark cord against a deep obsidian backdrop, warm bronze rim lighting, no text, no numerals, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-silver',
    aspect: 'square_hd',
    prompt:
      'A polished silver medallion with crossed swords engraving and ornate edge filigree, dark obsidian backdrop, cool silver rim lighting, no text, no numerals, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-gold',
    aspect: 'square_hd',
    prompt:
      'A bright gold medallion with a crown engraving and sunburst rays, dark obsidian backdrop, warm golden rim lighting and lens flare, no text, no numerals, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-platinum',
    aspect: 'square_hd',
    prompt:
      'A platinum metallic shield with diamond accents in the centre, sleek modern design, dark obsidian backdrop, cool white-silver rim lighting, no text, no numerals, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-diamond',
    aspect: 'square_hd',
    prompt:
      'A faceted cyan diamond gem floating in space with refracted rainbow light, surrounded by smaller diamond shards, dark obsidian backdrop, prismatic light flares, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-sapphire',
    aspect: 'square_hd',
    prompt:
      'A deep blue faceted sapphire gem floating in space, intense blue glow from within, surrounded by smaller blue shards, dark obsidian backdrop, deep blue rim lighting, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-ruby',
    aspect: 'square_hd',
    prompt:
      'A glowing red ruby gem with a star pattern inside, floating in space with red light flares around it, dark obsidian backdrop, intense crimson glow, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-obsidian',
    aspect: 'square_hd',
    prompt:
      'A jet-black obsidian crystal shard with sharp angular facets, deep purple-violet glow at its core, floating in space with violet sparks, dark backdrop with subtle purple haze, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-mythic',
    aspect: 'square_hd',
    prompt:
      'A glowing emerald-green mythical orb crystal with swirling green energy inside and outer ring of floating runes, intense green god rays, dark obsidian backdrop, magical aura, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'vip-crown',
    aspect: 'square_hd',
    prompt:
      'An ornate golden royal crown with multicoloured gemstones (red ruby, blue sapphire, green emerald) embedded in it, floating in mid-air, intense golden god rays, dark obsidian backdrop, swirling gold dust, no text, photoreal 3D render, centred premium product showcase',
  },

  // Promo + reload supporting visuals
  {
    slug: 'promo-ticket',
    aspect: 'square_hd',
    prompt:
      'A premium golden voucher ticket card with rose-gold trim and a perforated edge, floating diagonally in mid-air with magenta and purple glow surrounding it, glowing barcode line down one side (no readable text), dark obsidian backdrop, magenta-violet rim lighting, photoreal 3D render, centred premium product shot',
  },
  // ─── Bonus promotion banners ────────────────────────────────────────
  {
    slug: 'bonus-welcome',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic luxury welcome scene: a glowing red doorway opening to reveal a treasure room overflowing with gold coins, stacks of casino chips and a few CS2 knife skins floating in golden light beams, intense dramatic chiaroscuro lighting with deep shadows on the left side, warm amber and gold colour palette, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium casino welcome bonus key art',
  },
  {
    slug: 'bonus-reload',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic shot of a massive rotating circular casino chip vault mechanism with electric blue energy beams cascading down, gold and blue casino chips spinning in mid-air, neon blue rim lighting on metallic surfaces, dramatic side lighting from the right, deep navy and cool blue colour palette, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium weekly reload bonus key art',
  },
  {
    slug: 'bonus-highroller',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic high-roller VIP scene: an opulent purple velvet vault with a massive diamond pedestal in the centre holding glowing chips and stacks of $100 bills, deep purple and royal violet lighting with magenta accents, gold trim everywhere, luxurious chandelier light from above, dramatic side rim lighting, deep purple colour palette, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium high-roller bonus key art',
  },
  {
    slug: 'bonus-cashback',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic shot of golden coins raining back into an open vault from above, with reverse-direction motion blur showing money flowing back to the player, warm amber gold lighting with green accents in the corners, deep shadows, treasure flowing in a downward arc, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium cashback rebate bonus key art',
  },
  {
    slug: 'bonus-weekend',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic neon nightclub-meets-casino scene with cyber pink and electric cyan neon lights, hot pink glowing roulette wheel partially visible on the right, magenta cocktail glasses and casino chips floating, dramatic dark atmosphere with vibrant pink and cyan rim lighting, hot pink and electric cyan colour palette, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium weekend party bonus key art',
  },
  {
    slug: 'bonus-freebet',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic shot of a glowing emerald-green ticket or coupon floating in mid-air with green light particles streaming outward, surrounded by playing cards and casino chips frozen in motion, intense green glow with deep black backdrop, emerald and forest-green colour palette, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium free bet bonus key art',
  },

  // ─── Battle Pass — Phantom Strike (Season 1) ────────────────────────
  {
    slug: 'bp-phantom-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark futuristic battle arena from a CS2-style first-person view, with a glowing translucent phantom knife blade hovering in the air at the centre, electric green plasma trails swirling around it, debris and dust particles frozen in mid-motion, deep crimson red and electric green dual-tone lighting, smoky atmosphere, dramatic chiaroscuro, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium battle pass season key art',
  },
  {
    slug: 'bp-tier-10',
    aspect: 'square_hd',
    prompt:
      'A glowing emerald-green CS2-style case crate floating in mid-air with green energy particles streaming outward, neon green rim lighting, dark obsidian backdrop, no text, photoreal 3D render, centred premium reward art',
  },
  {
    slug: 'bp-tier-25',
    aspect: 'square_hd',
    prompt:
      'A CS2-style red and silver weapon skin pistol floating diagonally in mid-air with motion blur trails, hot crimson red rim lighting, sparks and tracer effects, dark backdrop, no text, photoreal 3D render, centred premium weapon skin reward',
  },
  {
    slug: 'bp-tier-50',
    aspect: 'square_hd',
    prompt:
      'A CS2-style tactical glove pair with intricate stitching and metallic accents, floating in mid-air, gold and emerald accent lighting, dramatic side rim light, dark backdrop, no text, photoreal 3D render, centred premium glove skin reward',
  },
  {
    slug: 'bp-tier-75',
    aspect: 'square_hd',
    prompt:
      'A glowing prestige medallion with a stylised phantom dagger engraving and laurel wreath, deep emerald green glow inside the metallic gold frame, floating in mid-air, dark obsidian backdrop, no text, photoreal 3D render, centred premium achievement medal',
  },
  {
    slug: 'bp-tier-100',
    aspect: 'square_hd',
    prompt:
      'A legendary CS2-style karambit knife with a curved blade made of swirling emerald green plasma energy and a black tactical handle, floating diagonally in mid-air with intense green god rays, swirling green particles, dramatic spotlight from above, dark obsidian backdrop, no text, photoreal 3D render, centred ultimate premium reward — the most epic knife reveal',
  },

  // Chapter banner art — one cinematic backdrop per chapter (10 total)
  {
    slug: 'bp-chapter-1',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark misty industrial warehouse at night with a single overhead spotlight beam, dust particles floating, hint of green ambient glow from a distant computer terminal, minimal sci-fi atmosphere, deep teal and obsidian colour palette, no people, no text, photoreal 3D render, battle pass chapter 1 backdrop',
  },
  {
    slug: 'bp-chapter-2',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark abandoned subway tunnel with emerald green LED strip lighting along the walls, water reflections on the floor, faint green mist, dramatic perspective deep into the tunnel, deep green and dark steel colour palette, no people, no text, photoreal 3D render, battle pass chapter 2 backdrop',
  },
  {
    slug: 'bp-chapter-3',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark rooftop helipad at night with electric blue runway lights forming a pattern, distant city skyline blurred in fog, dramatic side lighting, deep navy and cyan colour palette, no people, no text, photoreal 3D render, battle pass chapter 3 backdrop',
  },
  {
    slug: 'bp-chapter-4',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark armoury vault with rows of empty weapon racks fading into the shadows, single warm amber spotlight from above, dust and smoke ambience, deep amber and obsidian colour palette, no people, no weapons visible clearly, photoreal 3D render, battle pass chapter 4 backdrop',
  },
  {
    slug: 'bp-chapter-5',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark underground bunker with red emergency lighting strips along the floor and ceiling, concrete walls with subtle damage texture, dramatic perspective, deep crimson red and dark grey colour palette, no people, no text, photoreal 3D render, battle pass chapter 5 backdrop',
  },
  {
    slug: 'bp-chapter-6',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark glass server room with rows of glowing purple-violet server racks fading into the shadows, neon purple ambient lighting, lens flares, deep violet and obsidian colour palette, no people, no text, photoreal 3D render, battle pass chapter 6 backdrop',
  },
  {
    slug: 'bp-chapter-7',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark cathedral interior with stained glass casting fragmented gold and pink light onto the obsidian floor, faint smoke, dramatic god rays from above, deep gold and rose-pink colour palette, no people, no text, photoreal 3D render, battle pass chapter 7 backdrop',
  },
  {
    slug: 'bp-chapter-8',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark futuristic forge with molten metal flowing down channels in the floor, bright orange glow from the lava streams, dark obsidian forge tools silhouetted, deep orange and black colour palette, no people, no text, photoreal 3D render, battle pass chapter 8 backdrop',
  },
  {
    slug: 'bp-chapter-9',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark icy mountain peak at night under a starlit aurora sky, sharp obsidian rocks in foreground, ethereal green-cyan northern lights, dramatic side lighting, deep cyan and dark blue colour palette, no people, no text, photoreal 3D render, battle pass chapter 9 backdrop',
  },
  {
    slug: 'bp-chapter-10',
    aspect: 'landscape_4_3',
    prompt:
      'A cinematic dark throne room with a single obsidian throne in the centre, intense golden god rays from a high stained-glass window behind, smoke and ember particles swirling in the light, deep gold and obsidian colour palette, no people, no text, photoreal 3D render, battle pass chapter 10 finale backdrop',
  },

  // Reward-type icons — used inside every tier card depending on reward kind
  {
    slug: 'bp-reward-cc',
    aspect: 'square_hd',
    prompt:
      'A small pile of glowing emerald-green casino chips and coins stacked compactly in the centre of the frame, soft green ambient glow, single overhead spotlight, dark obsidian backdrop, no text on the coins, no logos, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'bp-reward-key',
    aspect: 'square_hd',
    prompt:
      'A single ornate golden key with intricate filigree floating diagonally in mid-air, warm amber glow around it, gold dust particles, dark obsidian backdrop, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'bp-reward-spin',
    aspect: 'square_hd',
    prompt:
      'A glowing electric-purple lightning bolt token medallion floating in mid-air with violet energy crackling around it, swirling purple particles, dark obsidian backdrop, no text, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'bp-reward-badge',
    aspect: 'square_hd',
    prompt:
      'A stylised obsidian shield medallion with a glowing emerald phantom dagger emblem in the centre and intricate metallic gold trim, floating in mid-air, dark backdrop with subtle green glow, no text, photoreal 3D render, centred premium achievement badge',
  },

  // ─── Quests page art ────────────────────────────────────────────────
  {
    slug: 'quests-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark mission briefing room with multiple glowing emerald-green holographic checklists and progress bars floating in mid-air, subtle blueprint lines on the walls, deep teal and dark obsidian colour palette, single overhead spotlight, dust particles, no people, no readable text, ultra-wide cinematic shot, photoreal 3D render, premium daily mission hub key art',
  },
  {
    slug: 'quest-chest-daily',
    aspect: 'square_hd',
    prompt:
      'A medium-sized obsidian black treasure chest with emerald-green metallic trim and a glowing green crystal embedded in the centre of the lid, lid slightly ajar emitting green light beams, dark studio backdrop, floating green particles, single overhead spotlight, no text, photoreal 3D render, centred premium daily reward chest',
  },
  {
    slug: 'quest-chest-weekly',
    aspect: 'square_hd',
    prompt:
      'A large premium obsidian treasure chest with intricate gold filigree, glowing amber crystal in the centre lid, opening with golden light beams shooting upward and gold coins and emerald gems overflowing, dramatic spotlights, dark studio backdrop, no text, photoreal 3D render, centred premium weekly meta reward chest',
  },
  {
    slug: 'quest-icon-xp',
    aspect: 'square_hd',
    prompt:
      'A glowing emerald-green geometric crystal shard floating in mid-air with green energy emanating outward, sharp facets reflecting light, dark obsidian backdrop, no text, photoreal 3D render, centred premium XP shard token',
  },

  // Leaderboards hero
  {
    slug: 'leaderboards-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark championship podium with three obsidian and gold-trim steps, a massive golden trophy on the centre step emitting warm amber god rays from above, gold coins and floating CS2 knife skins suspended in mid-air around it, dramatic chiaroscuro lighting from above and behind, deep amber and obsidian colour palette with subtle emerald rim highlights, smoke and dust particles, no people, no text, no logos, ultra-wide cinematic shot, photoreal 3D render, premium daily race leaderboard key art',
  },

  // ─── Wallet page art ────────────────────────────────────────────────
  {
    slug: 'wallet-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic ultra-premium luxury vault scene with a massive open obsidian vault door (heavy circular bank-vault style with thick locking bolts and emerald-green glowing lock mechanism), inside the vault enormous stacks of golden coins and glowing emerald casino chips piled up and overflowing, gold coins cascading in mid-air, intense warm amber god rays piercing through from above mixed with emerald green ambient glow, dramatic chiaroscuro lighting, swirling dust and ember particles, polished black marble floor reflecting the gold light, no people, no text, no logos visible on any surface, ultra-wide cinematic shot, photoreal 8K 3D render, hyper-detailed, premium banking wallet hero key art with deep depth of field',
  },
  {
    slug: 'wallet-coin-btc',
    aspect: 'square_hd',
    prompt:
      'A single physical Bitcoin coin in matte gold with subtle orange glow, floating diagonally in mid-air, soft amber rim lighting, dark obsidian backdrop, gentle dust particles, no other text or markings, photoreal 3D render, centred premium product shot of a single coin only',
  },
  {
    slug: 'wallet-coin-eth',
    aspect: 'square_hd',
    prompt:
      'A single physical Ethereum coin in polished silver-grey metal with subtle blue-purple glow, floating diagonally in mid-air, cool violet rim lighting, dark obsidian backdrop, gentle dust particles, no other text, photoreal 3D render, centred premium product shot of a single coin only',
  },
  {
    slug: 'wallet-coin-usdt',
    aspect: 'square_hd',
    prompt:
      'A single physical Tether (USDT) coin in polished emerald-green metal with white-green glow, floating diagonally in mid-air, cool green rim lighting, dark obsidian backdrop, gentle dust particles, no other text, photoreal 3D render, centred premium product shot of a single coin only',
  },
  {
    slug: 'wallet-coin-ltc',
    aspect: 'square_hd',
    prompt:
      'A single physical Litecoin coin in polished silver metal with cool blue glow, floating diagonally in mid-air, cool blue rim lighting, dark obsidian backdrop, gentle dust particles, no other text, photoreal 3D render, centred premium product shot of a single coin only',
  },
  {
    slug: 'wallet-card',
    aspect: 'square_hd',
    prompt:
      'A premium black metallic credit card with brushed-steel finish and subtle holographic chip, floating diagonally in mid-air with motion blur, deep teal rim lighting, dark obsidian backdrop, no readable text or numbers on the card surface, photoreal 3D render, centred premium product shot',
  },
  {
    slug: 'wallet-skin-trade',
    aspect: 'square_hd',
    prompt:
      'A premium CS2-style tactical knife (curved karambit blade with black wrapped handle) floating diagonally in mid-air with motion blur, surrounded by emerald-green energy particles streaming around it, dramatic spotlight from above casting a sharp shadow, polished obsidian-black backdrop with subtle gradient, hint of emerald rim lighting on the blade edge, no text, no logos, photoreal 8K 3D render, hyper-detailed, premium skin trade key art shot, centred composition',
  },
  {
    slug: 'wallet-coin-stack',
    aspect: 'landscape_4_3',
    prompt:
      'A dramatic close-up of a tall stack of golden CrazyCase casino chips with emerald-green crystal cores embedded in each chip, mid-air with subtle scattering of loose chips around the base, warm amber and emerald dual lighting, deep dark obsidian backdrop, dust particles, no text, photoreal 3D render, premium chip stack hero shot',
  },

  // Inventory page hero
  {
    slug: 'inventory-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark armoury display wall with rows of CS2-style weapon skins (knives, pistols, rifles) mounted in glowing recessed niches with emerald rim lighting, polished obsidian-black walls, dramatic side lighting from above, weapons floating in mid-air with slight perspective, deep emerald and gold dual tone, swirling dust particles, no people, no text, no logos, ultra-wide cinematic shot, photoreal 8K 3D render, hyper-detailed, premium skin inventory key art with deep depth of field',
  },

  // Profile page hero — atmospheric, identity-focused
  {
    slug: 'profile-hero',
    aspect: 'landscape_16_9',
    prompt:
      'A cinematic dark private gentlemen lounge interior with deep obsidian leather chesterfield armchair facing a tall window, glowing emerald-green warm lamp on a side table next to a stack of casino chips and a CS2-style knife resting on the leather, dramatic side lighting with golden hour ambient glow from the window, deep amber and emerald dual tone, swirling dust particles in the light beam, no people, no text, no logos, ultra-wide cinematic shot, photoreal 8K 3D render, premium personal profile key art with deep depth of field',
  },
  {
    slug: 'reload-coins',
    aspect: 'landscape_16_9',
    prompt:
      'A massive pile of glowing electric-blue casino chips and golden coins cascading down from above, with floating CS2 skin crates in the background, deep blue and gold dramatic lighting, dark cinematic backdrop, dust particles, lens flares, no text, no logos, photoreal 3D render, premium deposit bonus key art',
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
      negative_prompt: 'text, letters, logos, watermark, ui buttons, dialog box, hands, fingers, blurry, low quality, deformed',
      image_size: aspect,
      num_inference_steps: 4,
      enable_safety_checker: true,
    }),
  });
  if (!res.ok) throw new Error(`submit ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (!data.request_id) throw new Error(`no request_id`);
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
  const BATCH = 2;
  for (let i = 0; i < queue.length; i += BATCH) {
    const slice = queue.slice(i, i + BATCH);
    await Promise.all(slice.map((s, j) => generateOne(s, i + j, queue.length).catch((err) => {
      console.error(`  ${s.slug} failed:`, err.message);
    })));
  }
  console.log(`\nDone.`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
