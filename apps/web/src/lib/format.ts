/**
 * Format CC (integer cents) as a human-readable CC amount.
 * 12450 → "12,450" — the UI shows "CC" suffix separately so it can be styled.
 */
export function formatCC(cc: bigint): string {
  return cc.toLocaleString('en-US');
}

/**
 * Approximate fiat value for display alongside CC. 1 CC = $0.01.
 * Output omits trailing zeros for prices under $1 (e.g. "$0.80").
 */
export function ccToUsd(cc: bigint): string {
  const dollars = Number(cc) / 100;
  return dollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  });
}

const RARITY_COLOR: Record<string, string> = {
  consumer: '#b0c3d9',
  industrial: '#5e98d9',
  milspec: '#4b69ff',
  restricted: '#8847ff',
  classified: '#d32ce6',
  covert: '#eb4b4b',
  contraband: '#e4ae39',
};

export function rarityColor(rarity: string): string {
  return RARITY_COLOR[rarity] ?? '#8e8e93';
}

const RARITY_LABEL: Record<string, string> = {
  consumer: 'Consumer',
  industrial: 'Industrial',
  milspec: 'Mil-Spec',
  restricted: 'Restricted',
  classified: 'Classified',
  covert: 'Covert',
  contraband: 'Special',
};

export function rarityLabel(rarity: string): string {
  return RARITY_LABEL[rarity] ?? rarity;
}
