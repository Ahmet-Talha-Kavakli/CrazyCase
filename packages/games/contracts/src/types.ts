import type { CC, SkinItem } from './deps';

/**
 * Trade-up Contracts — Hellcase / Farmskins flavour.
 *
 * The player commits 3-10 input skins (or a CC stake the server treats as a
 * synthetic skin of that value) and one of three difficulty brackets. The
 * server samples a single output skin from a pool whose value range scales
 * with both the input total and the chosen bracket.
 *
 * Difficulty determines:
 *   - the **multiplier band** applied to the input total to bound the output
 *     price range (Easy stays close to input, Hard swings wide)
 *   - the **house edge** (Easy lowest, Hard highest)
 *
 * Same provably-fair primitive as case-opening: an HMAC-SHA256 hex output is
 * mapped to a weighted pick on the output pool.
 */
export type ContractDifficulty = 'easy' | 'medium' | 'hard';

export const CONTRACT_DIFFICULTIES: readonly ContractDifficulty[] = [
  'easy',
  'medium',
  'hard',
] as const;

export interface DifficultyConfig {
  /** Lower bound multiplier on the input total (e.g. 0.6 → output ≥ 60% of input). */
  minMultiplier: number;
  /** Upper bound multiplier on the input total (e.g. 2.0 → output ≤ 200% of input). */
  maxMultiplier: number;
  /** House edge applied multiplicatively to the mean output value. */
  houseEdge: number;
}

/**
 * Hellcase-inspired brackets. Easy keeps you close to break-even, Hard is the
 * big-swing mode where the house edge bites hardest but jackpots are widest.
 */
export const CONTRACT_DIFFICULTY_CONFIG: Record<ContractDifficulty, DifficultyConfig> = {
  easy: { minMultiplier: 0.6, maxMultiplier: 1.6, houseEdge: 0.95 },
  medium: { minMultiplier: 0.3, maxMultiplier: 3.0, houseEdge: 0.92 },
  hard: { minMultiplier: 0.1, maxMultiplier: 8.0, houseEdge: 0.88 },
};

/** Minimum number of source skins required to form a contract. */
export const CONTRACT_MIN_INPUTS = 3;
/** Maximum number of source skins allowed in a single contract. */
export const CONTRACT_MAX_INPUTS = 10;

/** Default difficulty the page opens on. */
export const CONTRACT_DEFAULT_DIFFICULTY: ContractDifficulty = 'medium';

/**
 * A weighted entry in the output pool. The engine picks one of these via the
 * standard weighted-random algorithm shared with case-opening — same HMAC
 * primitives, same walk-the-cumulative-axis logic.
 */
export interface ContractPoolItem {
  skin: SkinItem;
  /** Selection weight. Pool weights are normalised against their sum. */
  weight: number;
}

export interface ContractsInput {
  /** Total value of the source skins in CC (sum of input skin prices). */
  inputValueCC: CC;
  difficulty: ContractDifficulty;
}

export interface ContractsResult {
  /** Sampled skin from the bracketed pool. */
  wonSkin: SkinItem;
  /** Cumulative value of the won skin (server-canonical price, in CC). */
  wonValueCC: CC;
  /** Difficulty used for the run. */
  difficulty: ContractDifficulty;
  /** The (min, max) CC band the output was sampled from. */
  minOutputCC: CC;
  maxOutputCC: CC;
  /** Net delta vs the input value (positive = profit). */
  netCC: CC;
}
