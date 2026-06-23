export type GameStatus = 'playable' | 'soon';

export interface GameMeta {
  slug: string;
  name: string;
  tagline: string;
  status: GameStatus;
  /** Short single-word category for filtering / grouping. */
  category: 'core' | 'crash' | 'battle' | 'multiplayer' | 'classic';
  /** Optional secondary label (e.g. Turkish flavour name) shown in lists. */
  altName?: string;
}

export const GAMES: readonly GameMeta[] = [
  { slug: 'case-opening',  name: 'Case Opening',     tagline: 'Klasik kasa açma',          category: 'core',         status: 'playable' },
  { slug: 'case-battles',  name: 'Case Battles',     tagline: '1v1 / 2v2 / 4-way',         category: 'battle',       status: 'playable' },
  { slug: 'crash',         name: 'Crash',            tagline: 'Klasik multiplier',         category: 'crash',        status: 'playable' },
  { slug: 'coinflip',      name: 'Coinflip',         tagline: '1v1 %50',                   category: 'battle',       status: 'playable' },
  { slug: 'roulette',      name: 'Roulette',         tagline: 'Kırmızı / Siyah / Yeşil',   category: 'classic',      status: 'playable' },
  { slug: 'mines',         name: 'Mines',            tagline: 'Mayın tarlası',             category: 'classic',      status: 'playable' },
  { slug: 'tower',         name: 'Tower',            tagline: 'Dikey mayın',               category: 'classic',      status: 'playable' },
  { slug: 'plinko',        name: 'Plinko',           tagline: 'Pegli top düşürme',         category: 'classic',      status: 'playable' },
  { slug: 'dice',          name: 'Dice',             tagline: 'Hi-Lo',                     category: 'classic',      status: 'playable' },
  { slug: 'upgrader',      name: 'Upgrader',         tagline: 'Skin yükseltme',            category: 'core',         status: 'playable' },
  { slug: 'contracts',     name: 'Contracts',        tagline: '10 düşük → 1 yeni',         category: 'core',         status: 'playable' },
  { slug: 'lava',          name: 'Çılgın Patates',   tagline: 'Hot-potato crash',          category: 'crash',        status: 'playable', altName: 'Lava' },
  { slug: 'skin-bonanza',  name: 'Skin Bonanza',     tagline: '6×5 cluster · tumble',      category: 'classic',      status: 'playable' },
] as const;

export const PLAYABLE_GAMES = GAMES.filter((g) => g.status === 'playable');
export const SOON_GAMES = GAMES.filter((g) => g.status === 'soon');

export type GameSlug = (typeof GAMES)[number]['slug'];
