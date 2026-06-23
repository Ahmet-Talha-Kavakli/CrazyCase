/**
 * Client-safe constants + pure helpers for Case Battles.
 *
 * Kept separate from lib/case-battles.ts so the client bundle doesn't pull in
 * server-only dependencies (provably-fair HMAC, supabase-admin, etc.).
 */

export type BattleMode = 'classic' | 'crazy' | 'terminal' | 'group';
export type BattleFormat = '1v1' | '2v2' | '1v1v1' | '1v1v1v1' | '3v3' | 'group';

export const ENTRY_FEE_BPS = 500; // 5.00%

export function applyEntryFee(buyInCC: bigint): { totalChargedCC: bigint; feeCC: bigint } {
  const feeCC = (buyInCC * BigInt(ENTRY_FEE_BPS)) / 10_000n;
  return { totalChargedCC: buyInCC + feeCC, feeCC };
}

export const FORMAT_LAYOUT: Record<BattleFormat, { slots: number; teamOf: number[] }> = {
  '1v1':       { slots: 2, teamOf: [0, 1] },
  '2v2':       { slots: 4, teamOf: [0, 0, 1, 1] },
  '1v1v1':     { slots: 3, teamOf: [0, 1, 2] },
  '1v1v1v1':   { slots: 4, teamOf: [0, 1, 2, 3] },
  '3v3':       { slots: 6, teamOf: [0, 0, 0, 1, 1, 1] },
  'group':     { slots: 4, teamOf: [0, 0, 0, 0] },
};

export function modeLabel(m: BattleMode): string {
  switch (m) {
    case 'classic':  return 'Classic';
    case 'crazy':    return 'Crazy';
    case 'terminal': return 'Terminal';
    case 'group':    return 'Group';
  }
}

/** Stable bot roster — same list used on client (picker UI) and server (validation). */
export const BOT_NAMES: readonly string[] = [
  'Vega', 'Krell', 'Nyx', 'Orin', 'Riza', 'Drax', 'Lyra',
  'Zane', 'Mira', 'Sable', 'Kova', 'Reva', 'Bolt', 'Vex',
  'Atlas', 'Cira', 'Glint', 'Hex', 'Juno', 'Onyx',
] as const;

export function formatLabel(f: BattleFormat): string {
  switch (f) {
    case '1v1':     return '1v1';
    case '2v2':     return '2v2';
    case '1v1v1':   return '1v1v1';
    case '1v1v1v1': return '1v1v1v1';
    case '3v3':     return '3v3';
    case 'group':   return 'Group';
  }
}
