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

export type CaseCategory =
  | 'popular'
  | 'starter'
  | 'budget'
  | 'premium'
  | 'knife'
  | 'gloves'
  | 'themed'
  | 'event';

export interface CaseConfig {
  id: string;
  slug: string;
  name: string;
  priceCC: CC;
  imageUrl: string;
  pool: SkinPoolItem[];
  /** Catalog grouping in lobby. Defaults to 'popular' if omitted. */
  category?: CaseCategory;
  /**
   * Decorative "old price" shown struck-through next to the real price when
   * `isOnSale` is true. Does NOT affect the actual debit — the wallet is
   * always charged `priceCC`. Purely a marketing/dopamine cue (Hellcase-style).
   */
  displayOriginalPriceCC?: CC;
  /** When true, lobby card shows a SALE chip + struck-through original price. */
  isOnSale?: boolean;
  /** When true, lobby surfaces it in promo slots/banners. */
  isFeatured?: boolean;
  /**
   * Visual base color for the lobby card. When set, the card renders the
   * matching color-base case image and composes the case's top skin on top.
   * Hellcase-style layered composition. When omitted, falls back to `imageUrl`.
   */
  colorTheme?: 'red' | 'blue' | 'green' | 'gold' | 'purple' | 'orange' | 'black' | 'cyan';
}

export interface CaseOpeningInput {
  caseId: string;
}

export interface CaseOpeningResult {
  caseId: string;
  wonSkin: SkinItem;
  rarity: SkinRarity;
}
