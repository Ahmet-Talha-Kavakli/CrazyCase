/**
 * Internal storage unit is integer cents (1 = $0.01). The "CC" naming is
 * legacy — display always uses USD. formatUsd/parseUsd are the canonical helpers.
 */

/**
 * Render an integer cent value as a USD string with `$` prefix.
 * Examples: 1037n → "$10.37", 100n → "$1.00", 5n → "$0.05".
 */
export function formatUsd(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const dollars = abs / 100n;
  const remainder = abs % 100n;
  const dollarsStr = dollars.toLocaleString('en-US');
  const centsStr = remainder.toString().padStart(2, '0');
  return `${negative ? '-' : ''}$${dollarsStr}.${centsStr}`;
}

/**
 * Render an integer cent value without the `$` prefix — for tabular layouts
 * where the symbol sits in a separate column.
 */
export function formatUsdAmount(cents: bigint): string {
  return formatUsd(cents).replace(/^[-]?\$/, (m) => m.replace('$', ''));
}

/**
 * Compact USD formatter: drops the trailing ".00" on whole-dollar values.
 * Used in slot-style UIs where bet/balance read cleaner without cents
 * for round numbers.
 * Examples: 1037n → "$10.37", 100n → "$1", 1700000n → "$17,000".
 */
export function formatUsdCompact(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const dollars = abs / 100n;
  const remainder = abs % 100n;
  const dollarsStr = dollars.toLocaleString('en-US');
  if (remainder === 0n) {
    return `${negative ? '-' : ''}$${dollarsStr}`;
  }
  const centsStr = remainder.toString().padStart(2, '0');
  return `${negative ? '-' : ''}$${dollarsStr}.${centsStr}`;
}

/**
 * Parse a user-entered USD string ("10.50", "10", "$10.50", "0.05") into an
 * integer cent bigint. Returns null on invalid / negative input.
 *
 * Accepts up to 2 decimal places; further digits are truncated.
 */
export function parseUsd(input: string): bigint | null {
  const trimmed = input.trim().replace(/^\$/, '').replace(/,/g, '');
  if (trimmed === '') return null;
  if (!/^\d+(?:\.\d{0,2})?$/.test(trimmed)) return null;
  const [whole, frac = ''] = trimmed.split('.');
  const fracPadded = (frac + '00').slice(0, 2);
  try {
    const cents = BigInt(whole ?? '0') * 100n + BigInt(fracPadded);
    return cents >= 0n ? cents : null;
  } catch {
    return null;
  }
}

/**
 * @deprecated Use formatUsd instead. Returns USD-formatted string (no longer
 * "CC count"). Kept for incremental migration — every call site should be
 * updated to formatUsd / formatUsdAmount.
 */
export function formatCC(cc: bigint): string {
  return formatUsdAmount(cc);
}

/**
 * @deprecated Same as formatUsd. Kept for transitional code that still calls
 * ccToUsd(balance).
 */
export function ccToUsd(cc: bigint): string {
  return formatUsd(cc);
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
