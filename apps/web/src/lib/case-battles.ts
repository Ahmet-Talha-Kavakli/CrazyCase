import 'server-only';
import { caseRoll, type SkinPoolItem } from '@crazycase/game-case-opening';
import { computeHMAC } from '@crazycase/provably-fair';
import type { CaseRecord, CaseItemRecord, SkinRecord } from './case-opening';
import {
  ENTRY_FEE_BPS as SHARED_ENTRY_FEE_BPS,
  applyEntryFee as sharedApplyEntryFee,
  FORMAT_LAYOUT as SHARED_FORMAT_LAYOUT,
  formatLabel as sharedFormatLabel,
  modeLabel as sharedModeLabel,
  type BattleFormat,
  type BattleMode,
} from './case-battles-shared';

export type { BattleFormat, BattleMode } from './case-battles-shared';
export const ENTRY_FEE_BPS = SHARED_ENTRY_FEE_BPS;
export const applyEntryFee = sharedApplyEntryFee;
export const FORMAT_LAYOUT = SHARED_FORMAT_LAYOUT;
export const formatLabel = sharedFormatLabel;
export const modeLabel = sharedModeLabel;

export interface BattleParticipant {
  /** Slot index (0..slotCount-1). */
  slot: number;
  /** Team index — same for teammates, distinct in FFA. */
  team: number;
  /** Null = empty slot, 'bot' for bot, otherwise user id. */
  userId: string | null;
  username: string;
  isBot: boolean;
  isCreator: boolean;
  joinedAt: number;
}

export interface BattleCaseRef {
  caseId: string;
  caseSlug: string;
  caseName: string;
  caseImageUrl: string;
  priceCC: bigint;
}

export interface BattleRoundPull {
  slot: number;
  skinId: string;
  skinName: string;
  skinWeapon: string | null;
  skinRarity: SkinRecord['rarity'];
  skinImageUrl: string | null;
  valueCC: bigint;
  reel: ReelSkin[];
  reelWinningIndex: number;
}

export interface ReelSkin {
  id: string;
  name: string;
  weapon: string | null;
  rarity: SkinRecord['rarity'];
  imageUrl: string | null;
  priceCC: bigint;
}

export interface BattleRoundResolved {
  /** 1-based round index (matches case order). */
  roundNumber: number;
  caseRef: BattleCaseRef;
  /** One pull per slot — index matches participant slot. */
  pulls: BattleRoundPull[];
  /** Per-round PF: HMAC raw + nonce. */
  nonce: number;
  rngRaws: string[];
}

export interface BattleResolution {
  rounds: BattleRoundResolved[];
  /** Running totals per slot after each round (cumulative pull value). */
  perSlotTotals: bigint[];
  /** Winning slot(s) — multiple for ties before sudden death; single after. */
  winningSlots: number[];
  /** Winning team index. */
  winningTeam: number | null;
  /** Pot in CC after fees. */
  potAfterFeeCC: bigint;
  /** Per-winner payout. */
  perWinnerPayoutCC: bigint;
}

// ---------------------------------------------------------------------------
// Reel builder (per-slot, same shape as case-opening)
// ---------------------------------------------------------------------------

const REEL_LENGTH = 60;
const REEL_WIN_INDEX = 45;

function makeRng(seed: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    h = h >>> 0;
    return h / 0x100000000;
  };
}

function buildReel(
  pool: CaseItemRecord[],
  winningSkinId: string,
  randHex: string,
): ReelSkin[] {
  const rng = makeRng(randHex);
  const reel: ReelSkin[] = new Array(REEL_LENGTH);
  const bySkin = new Map<string, CaseItemRecord>();
  for (const it of pool) bySkin.set(it.skinId, it);

  const winning = bySkin.get(winningSkinId);
  if (!winning) throw new Error('battle reel: missing winning skin');
  reel[REEL_WIN_INDEX] = toReelSkin(winning.skin);

  // High-rarity neighbours for near-miss feel.
  const sortedByPrice = [...pool].sort((a, b) => (a.skin.priceCC > b.skin.priceCC ? -1 : 1));
  const topTier = sortedByPrice.slice(0, Math.min(4, sortedByPrice.length));
  for (const idx of [REEL_WIN_INDEX - 2, REEL_WIN_INDEX - 1, REEL_WIN_INDEX + 1, REEL_WIN_INDEX + 2]) {
    if (idx < 0 || idx >= REEL_LENGTH) continue;
    const src = topTier.length > 0 ? topTier : pool;
    const pick = src[Math.floor(rng() * src.length)];
    if (pick) reel[idx] = toReelSkin(pick.skin);
  }

  const totalWeight = pool.reduce((s, p) => s + p.weight, 0);
  for (let i = 0; i < REEL_LENGTH; i++) {
    if (reel[i] !== undefined) continue;
    let target = rng() * totalWeight;
    for (const p of pool) {
      target -= p.weight;
      if (target <= 0) {
        reel[i] = toReelSkin(p.skin);
        break;
      }
    }
    if (reel[i] === undefined) {
      reel[i] = toReelSkin(pool[pool.length - 1]!.skin);
    }
  }
  return reel;
}

function toReelSkin(skin: SkinRecord): ReelSkin {
  return {
    id: skin.id,
    name: skin.name,
    weapon: skin.weapon,
    rarity: skin.rarity,
    imageUrl: skin.imageUrl,
    priceCC: skin.priceCC,
  };
}

// ---------------------------------------------------------------------------
// Round resolver — given seeds and slot count, roll every player's drop.
// ---------------------------------------------------------------------------

export interface ResolveRoundInput {
  caseRecord: CaseRecord;
  serverSeed: string;
  /** Global client seed (deterministic from battle id + per-slot public seeds). */
  clientSeed: string;
  roundNumber: number;
  slotCount: number;
}

export async function resolveRound(input: ResolveRoundInput): Promise<BattleRoundResolved> {
  const { caseRecord, serverSeed, clientSeed, roundNumber, slotCount } = input;

  const enginePool = caseRecord.items.map((it) => ({
    weight: it.weight,
    skin: {
      id: it.skinId,
      name: it.skin.name,
      weapon: it.skin.weapon ?? 'Item',
      exterior: 'FT' as const,
      rarity: it.skin.rarity,
      priceCC: it.skin.priceCC,
      imageUrl: it.skin.imageUrl ?? '',
    },
  })) as unknown as SkinPoolItem[];

  const pulls: BattleRoundPull[] = [];
  const rngRaws: string[] = [];

  for (let slot = 0; slot < slotCount; slot++) {
    // Per-slot nonce — base = roundNumber * MAX_SLOTS (32 is plenty) + slot.
    const nonce = roundNumber * 32 + slot;
    // Client seed for THIS pull = `${clientSeed}:${roundNumber}:${slot}` so each
    // slot rolls an independent, verifiable drop.
    const perPullClientSeed = `${clientSeed}:r${roundNumber}:s${slot}`;
    const rngRaw = await computeHMAC(serverSeed, perPullClientSeed, nonce);
    rngRaws.push(rngRaw);
    const winning = caseRoll(rngRaw, enginePool);
    const skinRecord = caseRecord.items.find((it) => it.skinId === winning.skin.id)?.skin;
    if (!skinRecord) throw new Error(`resolveRound: skin missing in pool ${winning.skin.id}`);

    const reel = buildReel(caseRecord.items, winning.skin.id, rngRaw);
    pulls.push({
      slot,
      skinId: skinRecord.id,
      skinName: skinRecord.name,
      skinWeapon: skinRecord.weapon,
      skinRarity: skinRecord.rarity,
      skinImageUrl: skinRecord.imageUrl,
      valueCC: skinRecord.priceCC,
      reel,
      reelWinningIndex: REEL_WIN_INDEX,
    });
  }

  return {
    roundNumber,
    caseRef: {
      caseId: caseRecord.id,
      caseSlug: caseRecord.slug,
      caseName: caseRecord.name,
      caseImageUrl: caseRecord.imageUrl,
      priceCC: caseRecord.priceCC,
    },
    pulls,
    nonce: roundNumber,
    rngRaws,
  };
}

// ---------------------------------------------------------------------------
// Mode resolver — pick winner(s) given fully resolved rounds + format/mode.
// ---------------------------------------------------------------------------

export interface ResolveOutcomeInput {
  rounds: BattleRoundResolved[];
  format: BattleFormat;
  mode: BattleMode;
  /** Sum of all entry buy-ins. Kept for accounting / fee reconciliation only —
   *  the payout is driven by the value of the skins actually pulled, NOT by
   *  the entry pot (CSGORoll-style). */
  potCC: bigint;
}

export function resolveOutcome(input: ResolveOutcomeInput): BattleResolution {
  const { rounds, format, mode } = input;
  const layout = FORMAT_LAYOUT[format];
  const slotCount = layout.slots;

  // Per-slot cumulative totals across all rounds — bu hem skin değerlerini
  // hem de payout pot'unu tanımlar.
  const perSlotTotals: bigint[] = new Array(slotCount).fill(0n);
  for (const r of rounds) {
    for (const p of r.pulls) {
      perSlotTotals[p.slot] = (perSlotTotals[p.slot] ?? 0n) + p.valueCC;
    }
  }

  // Açılan tüm skinlerin toplam $ değeri — kazanan tarafa ödenir.
  const totalSkinPot = perSlotTotals.reduce((a, b) => a + b, 0n);

  // Per-team totals (Classic/Crazy/Group). Terminal uses last-round only.
  const teamSet = new Set(layout.teamOf);
  const teamScores = new Map<number, bigint>();
  for (const team of teamSet) teamScores.set(team, 0n);

  if (mode === 'terminal') {
    const last = rounds[rounds.length - 1];
    if (last) {
      for (const p of last.pulls) {
        const team = layout.teamOf[p.slot]!;
        teamScores.set(team, (teamScores.get(team) ?? 0n) + p.valueCC);
      }
    }
  } else {
    for (let slot = 0; slot < slotCount; slot++) {
      const team = layout.teamOf[slot]!;
      teamScores.set(team, (teamScores.get(team) ?? 0n) + perSlotTotals[slot]!);
    }
  }

  let winningTeam: number | null = null;
  if (mode === 'group') {
    // Group modu: kazanan yok, toplam skin değeri tüm slotlara eşit bölüşülür.
    const winningSlots: number[] = [];
    for (let s = 0; s < slotCount; s++) winningSlots.push(s);
    const per = winningSlots.length > 0 ? totalSkinPot / BigInt(winningSlots.length) : 0n;
    return {
      rounds,
      perSlotTotals,
      winningSlots,
      winningTeam: 0,
      potAfterFeeCC: totalSkinPot,
      perWinnerPayoutCC: per,
    };
  }

  // Classic / Terminal: highest team wins. Crazy: lowest team wins.
  const sorted = [...teamScores.entries()].sort((a, b) =>
    mode === 'crazy' ? Number(a[1] - b[1]) : Number(b[1] - a[1]),
  );
  const top = sorted[0]!;
  const tiedTeams = sorted.filter((entry) => entry[1] === top[1]).map((e) => e[0]);
  winningTeam = tiedTeams[0]!;

  const winningSlots: number[] = [];
  for (let s = 0; s < slotCount; s++) {
    if (layout.teamOf[s] === winningTeam) winningSlots.push(s);
  }
  // Kazanan takım açılan tüm skinlerin toplam $ değerini alır; takım üyeleri
  // arasında eşit bölüşülür.
  const per = winningSlots.length > 0 ? totalSkinPot / BigInt(winningSlots.length) : 0n;

  return {
    rounds,
    perSlotTotals,
    winningSlots,
    winningTeam,
    potAfterFeeCC: totalSkinPot,
    perWinnerPayoutCC: per,
  };
}

/**
 * True iff resolveOutcome would have picked from a multi-way tie at the top —
 * caller should schedule a sudden-death round before paying out.
 */
export function isTied(input: ResolveOutcomeInput): boolean {
  const { rounds, format, mode } = input;
  if (mode === 'group') return false;
  const layout = FORMAT_LAYOUT[format];
  const teamScores = new Map<number, bigint>();
  for (const t of layout.teamOf) teamScores.set(t, 0n);

  const source = mode === 'terminal' ? [rounds[rounds.length - 1]].filter(Boolean) as BattleRoundResolved[] : rounds;
  for (const r of source) {
    for (const p of r.pulls) {
      const team = layout.teamOf[p.slot]!;
      teamScores.set(team, (teamScores.get(team) ?? 0n) + p.valueCC);
    }
  }
  const vals = [...teamScores.values()].sort((a, b) =>
    mode === 'crazy' ? Number(a - b) : Number(b - a),
  );
  return vals.length >= 2 && vals[0] === vals[1];
}

// ---------------------------------------------------------------------------
// Bot name pool — used when a creator fills empty slots with bots.
// ---------------------------------------------------------------------------

import { BOT_NAMES } from './case-battles-shared';
export { BOT_NAMES } from './case-battles-shared';

/**
 * Picks a bot name not already taken in this battle. Caller may pass a
 * preferred name (selected via the UI bot picker) — we accept it if free,
 * otherwise fall back to a random available one.
 */
export function pickBotName(used: Set<string>, preferred?: string): string {
  if (preferred !== undefined) {
    const tag = preferred.startsWith('Bot ') ? preferred : `Bot ${preferred}`;
    if (!used.has(tag) && BOT_NAMES.some((n) => `Bot ${n}` === tag)) return tag;
  }
  for (let i = 0; i < BOT_NAMES.length; i++) {
    const candidate = BOT_NAMES[(i + Math.floor(Math.random() * BOT_NAMES.length)) % BOT_NAMES.length]!;
    const tag = `Bot ${candidate}`;
    if (!used.has(tag)) return tag;
  }
  return `Bot ${Math.floor(Math.random() * 9999)}`;
}
