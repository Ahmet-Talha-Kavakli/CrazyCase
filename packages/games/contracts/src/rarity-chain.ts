import type { SkinRarity } from './deps';

/**
 * Canonical CS:GO rarity tier chain, ordered from lowest to highest.
 *
 * Trade-up contracts always promote inputs by exactly one tier — 10× milspec →
 * 1× restricted, 10× restricted → 1× classified, and so on. Contraband is the
 * top tier (knife / glove drops) and has no further tier above it, so it cannot
 * be used as input for a contract.
 */
export const RARITY_CHAIN: readonly SkinRarity[] = [
  'consumer',
  'industrial',
  'milspec',
  'restricted',
  'classified',
  'covert',
  'contraband',
] as const;

/**
 * Given a source rarity, return the rarity tier one step above it.
 *
 * Returns `null` when the source rarity is at the top of the chain
 * (contraband) — there is no tier above it, so a contract is impossible.
 * Returns `null` for unknown rarities (defensive — keeps callers from
 * silently coercing bad input into the consumer tier).
 */
export function nextRarity(rarity: SkinRarity): SkinRarity | null {
  const idx = RARITY_CHAIN.indexOf(rarity);
  if (idx < 0) return null;
  if (idx >= RARITY_CHAIN.length - 1) return null;
  return RARITY_CHAIN[idx + 1] ?? null;
}

/**
 * Inverse of nextRarity — useful for verifier flows that walk the chain
 * backwards (e.g. "did this output legitimately come from a contract of the
 * tier below?"). Returns null when the rarity is at the bottom of the chain.
 */
export function previousRarity(rarity: SkinRarity): SkinRarity | null {
  const idx = RARITY_CHAIN.indexOf(rarity);
  if (idx <= 0) return null;
  return RARITY_CHAIN[idx - 1] ?? null;
}

/**
 * Number of source skins required to form one contract. Canonical CS:GO value.
 * Exposed as a constant so the UI, validator and engine all agree.
 */
export const CONTRACT_INPUT_COUNT = 10 as const;
