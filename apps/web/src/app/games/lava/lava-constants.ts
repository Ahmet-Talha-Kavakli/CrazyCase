/**
 * Visual constants for the Lava board. 8 cells with distinct, bold colours.
 * Each cell also has a Fal.ai-generated 3D treasure-chest image in the matching
 * colour, used as the closed-case visual during betting/decision phases.
 */
export const CELL_COLORS = [
  { bg: '#f59e3b', glow: 'rgba(245, 158, 59, 0.45)', image: '/games/lava/case-0-orange.webp' },
  { bg: '#3b9cf5', glow: 'rgba(59, 156, 245, 0.45)', image: '/games/lava/case-1-blue.webp' },
  { bg: '#f56b3b', glow: 'rgba(245, 107, 59, 0.45)', image: '/games/lava/case-2-red.webp' },
  { bg: '#86d935', glow: 'rgba(134, 217, 53, 0.45)', image: '/games/lava/case-3-green.webp' },
  { bg: '#a855f7', glow: 'rgba(168, 85, 247, 0.45)', image: '/games/lava/case-4-purple.webp' },
  { bg: '#e9c0a8', glow: 'rgba(233, 192, 168, 0.45)', image: '/games/lava/case-5-peach.webp' },
  { bg: '#ec4899', glow: 'rgba(236, 72, 153, 0.45)', image: '/games/lava/case-6-pink.webp' },
  { bg: '#14b8a6', glow: 'rgba(20, 184, 166, 0.45)', image: '/games/lava/case-7-teal.webp' },
] as const;

export const CHIP_AMOUNTS_CC = [100n, 500n, 1_000n, 5_000n, 10_000n, 50_000n];
