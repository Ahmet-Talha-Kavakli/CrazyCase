'use client';

import { useMemo } from 'react';

interface Props {
  /** Number of particles. Default 18. */
  count?: number;
  /** Particle color (CSS). Default accent-soft. */
  color?: string;
  /** Container className (must be position: relative). */
  className?: string;
  /** Particle size in px. Default 3. */
  size?: number;
  /** Drift speed multiplier — higher = faster. Default 1. */
  speed?: number;
}

/**
 * Pure-CSS floating particle field — gentle ambient motion for hero
 * backgrounds. Particles drift upward + sideways with randomised delays so
 * the pattern never repeats visibly. Zero JS per-frame cost (CSS animations).
 */
export function FloatingParticles({
  count = 18, color = 'rgba(34, 197, 94, 0.30)', className, size = 3, speed = 1,
}: Props) {
  const particles = useMemo(() => {
    return Array.from({ length: count }).map((_, i) => ({
      left: Math.random() * 100,
      bottom: -10 - Math.random() * 30,
      duration: (10 + Math.random() * 10) / speed,
      delay: Math.random() * -20,
      drift: (Math.random() - 0.5) * 40,
      sizeJitter: 0.7 + Math.random() * 0.6,
      key: i,
    }));
  }, [count, speed]);

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className ?? ''}`} aria-hidden>
      {particles.map((p) => (
        <span
          key={p.key}
          className="absolute rounded-full"
          style={{
            left: `${p.left}%`,
            bottom: `${p.bottom}%`,
            width: size * p.sizeJitter,
            height: size * p.sizeJitter,
            background: color,
            boxShadow: `0 0 ${size * 3}px ${color}`,
            animation: `cc-particle-float ${p.duration}s linear ${p.delay}s infinite`,
            ['--cc-drift' as string]: `${p.drift}px`,
          }}
        />
      ))}
      <style jsx>{`
        @keyframes cc-particle-float {
          0%   { transform: translate(0, 0) scale(1); opacity: 0; }
          10%  { opacity: 1; }
          90%  { opacity: 1; }
          100% { transform: translate(var(--cc-drift, 0), -110vh) scale(0.6); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
