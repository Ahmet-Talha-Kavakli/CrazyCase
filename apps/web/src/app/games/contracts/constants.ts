import type { SkinRarity } from '@crazycase/core';

/**
 * Mirrors @crazycase/game-contracts. Duplicated in the web app to avoid
 * adding a new workspace dependency to apps/web (see contracts-session.ts
 * for the same rationale).
 */
export const RARITY_CHAIN: readonly SkinRarity[] = [
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
];

export const CONTRACT_INPUT_COUNT = 10 as const;

export function nextRarity(rarity: SkinRarity): SkinRarity | null {
  const idx = RARITY_CHAIN.indexOf(rarity);
  if (idx < 0 || idx >= RARITY_CHAIN.length - 1) return null;
  return RARITY_CHAIN[idx + 1] ?? null;
}

/** Rarities that can act as sources for a contract (have a tier above). */
export const CONTRACTABLE_RARITIES: readonly SkinRarity[] = RARITY_CHAIN.slice(
  0,
  -1,
);
