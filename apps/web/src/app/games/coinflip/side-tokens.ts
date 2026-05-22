import type { CoinflipSide } from '@crazycase/game-coinflip';

/**
 * Side palette + labels. Centralised so the visual identity is consistent
 * across cards, fight animation, history strip, and the create form.
 */
export function sideColor(side: CoinflipSide): string {
  return side === 'T' ? 'var(--color-system-orange)' : 'var(--color-system-blue)';
}

export function sideLabel(side: CoinflipSide): string {
  return side === 'T' ? 'T' : 'CT';
}

export function sideName(side: CoinflipSide): string {
  return side === 'T' ? 'Terrorist' : 'Counter-Terrorist';
}

export function oppositeSide(side: CoinflipSide): CoinflipSide {
  return side === 'T' ? 'CT' : 'T';
}
