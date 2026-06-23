'use client';

import { useMemo } from 'react';

/**
 * Programmatic hero banner — pure SVG + CSS. No AI image generation (Fal
 * kept rendering wrong text/scrolls/extra weapons in earlier attempts).
 * Design: emerald radial mesh + animated sparks + rarity-coloured "skin
 * silhouette" cards floating across, evoking trade-up without literal skin
 * photography.
 */

const SPARKS = 40;

export function ContractsHero() {
  // Generate sparks once on mount with deterministic-ish placement so SSR
  // matches client. We use a simple LCG seeded by index.
  const sparks = useMemo(() => {
    const out: { cx: number; cy: number; r: number; delay: number }[] = [];
    let s = 1234;
    for (let i = 0; i < SPARKS; i++) {
      s = (s * 9301 + 49297) % 233280;
      const cx = (s / 233280) * 100;
      s = (s * 9301 + 49297) % 233280;
      const cy = (s / 233280) * 100;
      s = (s * 9301 + 49297) % 233280;
      const r = 0.4 + (s / 233280) * 1.1;
      s = (s * 9301 + 49297) % 233280;
      const delay = (s / 233280) * 4;
      out.push({ cx, cy, r, delay });
    }
    return out;
  }, []);

  return (
    <section className="contracts-hero">
      {/* Background gradient mesh */}
      <svg
        className="contracts-hero__svg"
        viewBox="0 0 1200 240"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden
      >
        <defs>
          <radialGradient id="hero-mesh-emerald" cx="20%" cy="50%" r="60%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
            <stop offset="50%" stopColor="#0a3b2c" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0a0c10" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hero-mesh-teal" cx="80%" cy="40%" r="50%">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0a0c10" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="hero-base" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0e1218" />
            <stop offset="100%" stopColor="#070a0e" />
          </linearGradient>
          <pattern id="hero-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(16,185,129,0.06)" strokeWidth="1" />
          </pattern>
        </defs>

        {/* Base */}
        <rect width="1200" height="240" fill="url(#hero-base)" />
        {/* Grid overlay */}
        <rect width="1200" height="240" fill="url(#hero-grid)" />
        {/* Emerald mesh */}
        <rect width="1200" height="240" fill="url(#hero-mesh-emerald)" />
        <rect width="1200" height="240" fill="url(#hero-mesh-teal)" />

        {/* Floating "skin" silhouette cards on the right side — abstract trade-up motif */}
        <g transform="translate(700, 60)" opacity="0.85">
          <FloatingCard x={0}   y={20}  w={120} h={80}  color="#4b69ff" />
          <FloatingCard x={130} y={10}  w={120} h={80}  color="#8847ff" />
          <FloatingCard x={260} y={30}  w={120} h={80}  color="#d32ce6" />
        </g>
        <g transform="translate(820, 130)" opacity="0.5">
          <FloatingCard x={0}   y={0}   w={100} h={70}  color="#eb4b4b" />
          <FloatingCard x={120} y={20}  w={100} h={70}  color="#caab05" />
        </g>

        {/* Sparks */}
        {sparks.map((p, i) => (
          <circle
            key={i}
            cx={`${p.cx}%`}
            cy={`${p.cy}%`}
            r={p.r}
            fill="#34d399"
            className="contracts-hero__spark"
            style={{ animationDelay: `${p.delay}s` }}
          />
        ))}
      </svg>

      {/* Foreground content */}
      <div className="contracts-hero__veil" aria-hidden />
      <div className="contracts-hero__content">
        <h1 className="contracts-hero__title">Trade-up kontratı</h1>
        <p className="contracts-hero__sub">
          3-10 skin koy, zorluk seç, tek skin kazan. Düşük değerlileri büyüğe çevir.
        </p>
      </div>
    </section>
  );
}

function FloatingCard({
  x, y, w, h, color,
}: { x: number; y: number; w: number; h: number; color: string }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect
        width={w}
        height={h}
        rx="10"
        fill={`${color}33`}
        stroke={`${color}88`}
        strokeWidth="1.5"
      />
      <rect x={0} y={0} width={w} height={3} fill={color} rx="10" />
      <rect x={12} y={h - 10} width={w / 2} height={3} rx="1.5" fill={color} opacity="0.6" />
    </g>
  );
}
