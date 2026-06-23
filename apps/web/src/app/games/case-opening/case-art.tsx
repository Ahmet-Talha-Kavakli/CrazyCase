'use client';

/**
 * CaseArt — shared Hellcase-style layered case visual.
 *
 * Composition (when colorTheme is set):
 *  - Layer 1: empty colored case base (one of the pre-generated _base-*.jpg).
 *  - Layer 2: skin/weapon overlay floating in the upper portion of the frame,
 *    looking like it's emerging from the case opening.
 *
 * Behavior:
 *  - Idle: base sharp, skin gently bobs up/down (cc-case-float animation).
 *  - Hover: base blurs + dims (focus shifts), skin centers + scales up.
 *
 * When colorTheme is null, falls back to a single full-bleed image (cf.imageUrl).
 *
 * Used in:
 *  - Lobby card (small, 260px stage)
 *  - Case detail page header (medium, parent decides height)
 *  - Promo banner (large)
 */
interface Props {
  /** Base image URL, used when colorTheme is null (legacy single-image fallback). */
  imageUrl: string;
  /** Display name (alt text). */
  name: string;
  /** Color theme — picks the pre-generated case base. Null = no overlay, use imageUrl directly. */
  colorTheme: string | null;
  /** Overlay skin (top item) image URL. Required when colorTheme is set. */
  overlayImageUrl: string | null;
  /** Overlay skin name (alt text). */
  overlayName: string | null;
  /** Glow color RGB string (e.g. "239,68,68"), used for drop shadows. */
  topRgb: string;
  /** Override the overlay size (max-height in px). Default 140 for lobby card. */
  overlayMaxHeight?: number;
  /** Override the overlay max width %. Default 60. */
  overlayMaxWidthPct?: number;
}

// Map color theme → pre-generated empty case base image.
// Bases are produced via /tmp/gen-bases.mjs in apps/web/public/case-art/.
const COLOR_BASE: Record<string, string> = {
  red:    '/case-art/_base-red.jpg',
  blue:   '/case-art/_base-blue.jpg',
  green:  '/case-art/_base-green.jpg',
  gold:   '/case-art/_base-gold.jpg',
  purple: '/case-art/_base-purple.jpg',
  orange: '/case-art/_base-orange.jpg',
  black:  '/case-art/_base-black.jpg',
  cyan:   '/case-art/_base-cyan.jpg',
};

export function CaseArt({
  imageUrl,
  name,
  colorTheme,
  overlayImageUrl,
  overlayName,
  topRgb,
  overlayMaxHeight = 140,
  overlayMaxWidthPct = 60,
}: Props) {
  const baseUrl = colorTheme !== null ? COLOR_BASE[colorTheme] ?? null : null;
  const hasOverlay = baseUrl !== null && overlayImageUrl !== null;

  if (!hasOverlay) {
    // Fallback: single image (legacy cases without a color theme)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt={name}
        loading="lazy"
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-110"
        style={{
          filter: `drop-shadow(0 18px 32px rgba(${topRgb}, 0.45))`,
          WebkitMaskImage: 'radial-gradient(ellipse 85% 100% at 50% 50%, #000 55%, transparent 100%)',
          maskImage: 'radial-gradient(ellipse 85% 100% at 50% 50%, #000 55%, transparent 100%)',
        }}
      />
    );
  }

  return (
    <>
      {/* Layer 1: empty colored case base. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={baseUrl}
        alt=""
        aria-hidden
        loading="lazy"
        className="cc-case-base absolute inset-0 h-full w-full object-cover transition-all duration-500"
        style={{
          filter: `blur(0px) brightness(1) drop-shadow(0 18px 32px rgba(${topRgb}, 0.45))`,
          WebkitMaskImage: 'radial-gradient(ellipse 85% 100% at 50% 50%, #000 55%, transparent 100%)',
          maskImage: 'radial-gradient(ellipse 85% 100% at 50% 50%, #000 55%, transparent 100%)',
          ['--cc-hover-filter' as string]: `blur(3px) brightness(0.85) drop-shadow(0 18px 32px rgba(${topRgb}, 0.45))`,
        }}
      />
      {/* Layer 2: skin overlay — floats in idle, centers on hover. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={overlayImageUrl}
        alt={overlayName ?? ''}
        loading="lazy"
        className="cc-case-float absolute left-1/2 top-1/2 z-[2] object-contain transition-transform duration-500 ease-out"
        style={{
          maxHeight: `${overlayMaxHeight}px`,
          maxWidth: `${overlayMaxWidthPct}%`,
          filter: `drop-shadow(0 10px 18px rgba(0,0,0,0.65)) drop-shadow(0 0 24px rgba(${topRgb}, 0.7))`,
        }}
      />
    </>
  );
}
