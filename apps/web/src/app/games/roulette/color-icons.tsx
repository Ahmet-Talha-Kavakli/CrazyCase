'use client';

import type { RouletteColor } from '@crazycase/game-roulette';

/**
 * CS:GO temalı renk ikonları — SVG, retina-ready, renkleri prop'la.
 *
 * Sembolizm:
 *   red    → ★ Covert rarity (CS skin'in en üst rarity grade'i — kırmızı yıldız)
 *   green  → 📦 Case (yeşil case açma — emerald accent)
 *   black  → 🥊 Glove (CS Gloves drop — koyu, premium)
 *
 * V2: Fal.ai ile asset-based PNG/WebP'lere geçişte sadece bu component değişir,
 * çağrı yerleri (bet panel, wheel) etkilenmez.
 */

interface IconProps {
  color: RouletteColor;
  size?: number;
  /** Foreground rengi (default: beyaz). */
  fill?: string;
}

export function ColorIcon({ color, size = 24, fill = '#fff' }: IconProps) {
  switch (color) {
    case 'red':
      return <CovertStarIcon size={size} fill={fill} />;
    case 'green':
      return <CaseIcon size={size} fill={fill} />;
    case 'black':
      return <GloveIcon size={size} fill={fill} />;
  }
}

/**
 * Covert rarity star — CS:GO'da en üst skin grade'i bir 5-uçlu yıldız sembolü ile
 * gösterilir. Roulette'in kırmızı slotu için ideal.
 */
function CovertStarIcon({ size, fill }: { size: number; fill: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M12 2.5l2.62 6.04 6.56.55-4.98 4.29 1.5 6.43L12 16.5l-5.7 3.31 1.5-6.43L2.82 9.09l6.56-.55L12 2.5z"
        fill={fill}
        stroke={fill}
        strokeWidth="0.5"
        strokeLinejoin="round"
      />
      {/* Inner shine */}
      <path
        d="M12 6.5l1.4 3.2 3.5.3-2.65 2.28.8 3.42L12 13.95l-3.05 1.75.8-3.42L7.1 10l3.5-.3L12 6.5z"
        fill="rgba(255,255,255,0.25)"
      />
    </svg>
  );
}

/**
 * Case (kasa) ikonu — yeşil için. Üstte kilit, açılabilir kapaklı kasa.
 */
function CaseIcon({ size, fill }: { size: number; fill: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Body */}
      <rect x="3.5" y="8" width="17" height="12" rx="1.5" fill={fill} />
      {/* Lid */}
      <rect x="3.5" y="6.5" width="17" height="3" rx="1" fill={fill} opacity="0.85" />
      {/* Handle */}
      <path
        d="M9 6V4.5C9 3.67 9.67 3 10.5 3h3c.83 0 1.5.67 1.5 1.5V6"
        stroke={fill}
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      {/* Lock */}
      <rect x="10.5" y="11.5" width="3" height="4" rx="0.5" fill="rgba(0,0,0,0.35)" />
      <circle cx="12" cy="13" r="0.7" fill={fill} />
      {/* Shine */}
      <rect x="3.5" y="6.5" width="17" height="1" fill="rgba(255,255,255,0.3)" />
    </svg>
  );
}

/**
 * Glove (eldiven) ikonu — siyah için. CS:GO'da Gloves özel bir kategori, siyah
 * slotun temsili.
 */
function GloveIcon({ size, fill }: { size: number; fill: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Avuç */}
      <path
        d="M6.5 11.5c0-3.5 1.5-6 4-7 .5-.2 1 .1 1.1.6l.6 4c.1.7.7 1.2 1.4 1.2h.5c.6 0 1.1.4 1.3 1l1.5 4.5c.6 1.8-.7 3.7-2.6 3.7H9.5c-1.65 0-3-1.35-3-3v-5z"
        fill={fill}
      />
      {/* Parmaklar */}
      <rect x="9" y="2.8" width="1.4" height="6" rx="0.7" fill={fill} />
      <rect x="11" y="2" width="1.4" height="7" rx="0.7" fill={fill} />
      <rect x="13" y="2.5" width="1.4" height="6.5" rx="0.7" fill={fill} />
      {/* Bilek bandı */}
      <rect x="6" y="16.5" width="9" height="3" rx="1" fill={fill} opacity="0.6" />
      <line x1="7" y1="18" x2="14" y2="18" stroke="rgba(0,0,0,0.25)" strokeWidth="0.5" />
      {/* Shine */}
      <path
        d="M8 11c0-2 0.8-3.5 2-4.2"
        stroke="rgba(255,255,255,0.25)"
        strokeWidth="0.8"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}
