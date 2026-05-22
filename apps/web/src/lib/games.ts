export interface GameMeta {
  slug: string;
  name: string;
  tagline: string;
}

export const GAMES: readonly GameMeta[] = [
  { slug: 'case-opening', name: 'Case Opening', tagline: 'Klasik kasa açma' },
  { slug: 'case-battles', name: 'Case Battles', tagline: '1v1 / 2v2 / 4-way' },
  { slug: 'crash', name: 'Crash', tagline: 'Klasik multiplier' },
  { slug: 'crash-plus', name: 'Rush', tagline: 'Crash+ — 2/100 erken crash' },
  { slug: 'crash-battle', name: 'Crash Battle', tagline: 'Multiplayer crash' },
  { slug: 'coinflip', name: 'Coinflip', tagline: '1v1 %50' },
  { slug: 'jackpot', name: 'Jackpot', tagline: 'Winner-take-all pot' },
  { slug: 'roulette', name: 'Roulette', tagline: 'Kırmızı / Siyah / Yeşil' },
  { slug: 'mines', name: 'Mines', tagline: 'Mayın tarlası' },
  { slug: 'tower', name: 'Tower', tagline: 'Dikey mayın' },
  { slug: 'plinko', name: 'Plinko', tagline: 'Pegli top düşürme' },
  { slug: 'dice', name: 'Dice', tagline: 'Hi-Lo' },
  { slug: 'wheel', name: 'Wheel of Fortune', tagline: 'Çark' },
  { slug: 'slot', name: 'Slot Machine', tagline: 'Sweet Bonanza tarzı' },
  { slug: 'upgrader', name: 'Upgrader', tagline: 'Skin yükseltme' },
  { slug: 'contracts', name: 'Contracts', tagline: '10 düşük → 1 yeni' },
  { slug: 'lava', name: 'Çılgın Patates', tagline: 'Hot-potato crash' },
  { slug: 'sniper-battles', name: 'Sniper Battles', tagline: 'Amiral battı + skin' },
  { slug: 'bingo', name: 'Bingo', tagline: 'Multiplayer sayı çekiliş' },
] as const;

export const GAME_SLUGS = GAMES.map((g) => g.slug);
export type GameSlug = (typeof GAMES)[number]['slug'];
