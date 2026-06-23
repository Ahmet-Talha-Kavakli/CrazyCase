'use client';

import type { ReactNode } from 'react';

interface Props {
  children?: ReactNode;
  /** Sweep duration. Default 2400ms. */
  duration?: number;
  /** Sweep color (rgba). Default white 0.10. */
  color?: string;
  /** Sweep width in % of element. Default 30. */
  widthPct?: number;
  className?: string;
}

/**
 * Diagonal shimmer sweep across the element. Used on:
 *  - Skeleton/loading states
 *  - Premium chips, "HOT" badges
 *  - Hero CTAs that need extra attention
 *
 * Pure CSS, infinite loop. Element must be `position: relative` (we set it).
 */
export function Shimmer({
  children, duration = 2400, color = 'rgba(255,255,255,0.10)', widthPct = 30, className,
}: Props) {
  return (
    <div className={`relative overflow-hidden ${className ?? ''}`}>
      {children}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(110deg, transparent 30%, ${color} 50%, transparent 70%)`,
          backgroundSize: `${100 + widthPct * 2}% 100%`,
          animation: `cc-shimmer-sweep ${duration}ms cubic-bezier(0.4,0,0.2,1) infinite`,
        }}
        aria-hidden
      />
      <style jsx>{`
        @keyframes cc-shimmer-sweep {
          0%   { background-position: -${100 + widthPct}% 0; }
          100% { background-position: ${100 + widthPct}% 0; }
        }
      `}</style>
    </div>
  );
}
