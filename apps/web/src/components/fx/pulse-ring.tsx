'use client';

interface Props {
  /** Pulse color (CSS color or var). */
  color?: string;
  /** Number of concentric rings. Default 2. */
  rings?: number;
  /** Animation duration per ring. Default 1800ms. */
  duration?: number;
  /** Max scale at peak. Default 2.4. */
  maxScale?: number;
  className?: string;
}

/**
 * Concentric pulse rings emanating from the centre. Used on:
 *  - "Live" indicators (red dot)
 *  - Active battle countdown badges
 *  - Daily Case "ready" notification
 *
 * Stacks N rings with offset delays so the pulse is continuous, not punctuated.
 */
export function PulseRing({
  color = 'var(--color-accent)', rings = 2, duration = 1800, maxScale = 2.4, className,
}: Props) {
  return (
    <div className={`pointer-events-none relative ${className ?? ''}`} aria-hidden>
      {Array.from({ length: rings }).map((_, i) => (
        <span
          key={i}
          className="absolute inset-0 rounded-full"
          style={{
            background: color,
            opacity: 0.45,
            animation: `cc-pulse-ring ${duration}ms cubic-bezier(0.4,0,0.2,1) ${(i * duration) / rings}ms infinite`,
            // Custom prop is read by the keyframe below
            ['--cc-pulse-max' as string]: String(maxScale),
          }}
        />
      ))}
      <style jsx>{`
        @keyframes cc-pulse-ring {
          0%   { transform: scale(1);   opacity: 0.45; }
          80%  { transform: scale(var(--cc-pulse-max, 2.4)); opacity: 0; }
          100% { transform: scale(var(--cc-pulse-max, 2.4)); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
