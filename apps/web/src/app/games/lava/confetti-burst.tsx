'use client';

import { useEffect, useMemo, useState } from 'react';

interface Props {
  /** Increment this to fire a new burst. */
  trigger: number;
}

interface Piece {
  id: number;
  left: number;
  top: number;
  delay: number;
  color: string;
  rotation: number;
  drift: number;
  fall: number;
  size: number;
  shape: 'rect' | 'circle';
}

const COLORS = [
  '#22a06b', '#2dba7c', '#f59e3b', '#ec4899',
  '#3b9cf5', '#a855f7', '#eab308', '#14b8a6',
  '#f43f5e', '#10b981',
];

/**
 * Crash-style confetti burst — 100 particles spraying upward and outward from
 * the centre of the board, gravity-pulled back down. Pieces alternate between
 * small rectangles and circles, with randomised colour, rotation, and drift.
 */
export function ConfettiBurst({ trigger }: Props) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (trigger === 0) return;
    setActive(trigger);
    const t = setTimeout(() => setActive(0), 2600);
    return () => clearTimeout(t);
  }, [trigger]);

  const pieces = useMemo<Piece[]>(() => {
    if (!active) return [];
    const N = 100;
    return Array.from({ length: N }, (_, i) => {
      // Originates from center-top of board, sprays in a fan upward
      const fanAngle = (Math.random() - 0.5) * 100; // -50..+50%
      return {
        id: i,
        left: 50 + fanAngle * 0.8,
        top: 30 + (Math.random() - 0.5) * 8,
        delay: Math.random() * 0.25,
        color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
        rotation: Math.random() * 1080 - 540,
        drift: (Math.random() - 0.5) * 380,
        fall: 280 + Math.random() * 320,
        size: 6 + Math.random() * 6,
        shape: Math.random() < 0.55 ? 'rect' : 'circle',
      };
    });
  }, [active]);

  if (!active) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={`${active}-${p.id}`}
          className="absolute block animate-confetti-fall"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.size}px`,
            height: `${p.shape === 'rect' ? p.size * 0.6 : p.size}px`,
            backgroundColor: p.color,
            borderRadius: p.shape === 'circle' ? '50%' : '2px',
            ['--cx' as string]: `${p.drift}px`,
            ['--cy' as string]: `${p.fall}px`,
            ['--cr' as string]: `${p.rotation}deg`,
            animationDelay: `${p.delay}s`,
            animationDuration: '2200ms',
            animationTimingFunction: 'cubic-bezier(.18,.69,.35,1)',
          }}
        />
      ))}
    </div>
  );
}
