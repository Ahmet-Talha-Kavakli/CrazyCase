import type { CC, SkinItem, SkinRarity } from '@crazycase/core';

export interface SkinPoolItem {
  skin: SkinItem;
  /**
   * Selection weight relative to other items in the pool. Higher = more common.
   * Weights map to CS2 rarity tiers via PF roll. They do not need to sum to any
   * specific total — the mapper normalises against the pool's sum.
   */
  weight: number;
}

export interface CaseConfig {
  id: string;
  slug: string;
  name: string;
  priceCC: CC;
  imageUrl: string;
  pool: SkinPoolItem[];
}

export interface CaseOpeningInput {
  caseId: string;
}

export interface CaseOpeningResult {
  caseId: string;
  wonSkin: SkinItem;
  rarity: SkinRarity;
}
