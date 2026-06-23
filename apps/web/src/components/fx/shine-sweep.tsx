'use client';

import type { ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** ms between sweeps. Default 3500ms. */
  interval?: number;
  /** Sweep tilt angle. Default -20deg. */
  angle?: number;
  className?: string;
}

/**
 * One-shot diagonal shine across a button/chip at intervals. More punctuated
 * than Shimmer (which is continuous) — used for "Yatır" CTAs and big banners
 * to feel like polished metal.
 */
export function ShineSweep({ children, interval = 3500, angle = -20, className }: Props) {
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`}>
      {children}
      <span
        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
        style={{
          background: 'linear-gradient(110deg, transparent 30%, rgba(255,255,255,0.45) 50%, transparent 70%)',
          transform: `skewX(${angle}deg) translateX(-100%)`,
          animation: `cc-shine-sweep ${interval}ms cubic-bezier(0.22,1,0.36,1) infinite`,
        }}
        aria-hidden
      />
      <style jsx>{`
        @keyframes cc-shine-sweep {
          0%, 70%, 100% { transform: skewX(${angle}deg) translateX(-100%); }
          85%           { transform: skewX(${angle}deg) translateX(320%); }
        }
      `}</style>
    </div>
  );
}
