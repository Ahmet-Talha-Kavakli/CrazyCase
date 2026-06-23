import type { SkinRarity } from '@/lib/case-opening';

export const RARITY_COLOR: Record<SkinRarity, string> = {
  consumer: '#b0c3d9',
  industrial: '#5e98d9',
  milspec: '#4b69ff',
  restricted: '#8847ff',
  classified: '#d32ce6',
  covert: '#eb4b4b',
  contraband: '#e4ae39',
  extraordinary: '#caab05',
};

export const RARITY_GLOW_RGB: Record<SkinRarity, string> = {
  consumer: '176, 195, 217',
  industrial: '94, 152, 217',
  milspec: '75, 105, 255',
  restricted: '136, 71, 255',
  classified: '211, 44, 230',
  covert: '235, 75, 75',
  contraband: '228, 174, 57',
  extraordinary: '202, 171, 5',
};

export const RARITY_LABEL: Record<SkinRarity, string> = {
  consumer: 'Consumer',
  industrial: 'Industrial',
  milspec: 'Mil-Spec',
  restricted: 'Restricted',
  classified: 'Classified',
  covert: 'Covert',
  contraband: 'Contraband',
  extraordinary: 'Extraordinary',
};

// Display order: lowest to highest tier.
export const RARITY_ORDER: SkinRarity[] = [
  'consumer', 'industrial', 'milspec', 'restricted',
  'classified', 'covert', 'contraband', 'extraordinary',
];

// Used to drive big-win behaviour (particles, takeover, audio drama).
export const RARITY_TIER: Record<SkinRarity, number> = {
  consumer: 0, industrial: 1, milspec: 2, restricted: 3,
  classified: 4, covert: 5, contraband: 6, extraordinary: 7,
};

export function isBigWin(rarity: SkinRarity): boolean {
  return RARITY_TIER[rarity] >= 5; // covert or higher
}

export function isJackpot(rarity: SkinRarity): boolean {
  return RARITY_TIER[rarity] >= 6; // contraband / extraordinary
}
