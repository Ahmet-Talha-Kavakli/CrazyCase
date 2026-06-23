'use client';

import { useRef, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Maximum tilt angle in degrees. Default 8. */
  max?: number;
  /** Scale on hover. Default 1.02. */
  scale?: number;
  /** Glare highlight overlay. Default true. */
  glare?: boolean;
  className?: string;
}

/**
 * 3D card tilt that follows the cursor. Pure CSS transform; no lib.
 *
 * Used on hero cards, case tiles, feature blocks where we want a premium
 * "this card responds to me" feel. Tilt is gentle (8° max) so it's
 * sophisticated, not gimmicky.
 *
 * A faint specular glare follows the cursor to amplify the depth illusion.
 */
export function Tilt({ children, max = 8, scale = 1.02, glare = true, className }: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);

  const onMove = (e: React.MouseEvent) => {
    const wrap = wrapRef.current;
    const inner = innerRef.current;
    if (!wrap || !inner) return;
    const r = wrap.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;  // 0..1
    const y = (e.clientY - r.top) / r.height;
    const rx = (0.5 - y) * max * 2;
    const ry = (x - 0.5) * max * 2;
    inner.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${scale})`;
    if (glareRef.current) {
      glareRef.current.style.background = `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,0.18), transparent 55%)`;
      glareRef.current.style.opacity = '1';
    }
  };

  const onLeave = () => {
    const inner = innerRef.current;
    if (inner) inner.style.transform = 'perspective(900px) rotateX(0) rotateY(0) scale(1)';
    if (glareRef.current) glareRef.current.style.opacity = '0';
  };

  return (
    <div ref={wrapRef} className={className} onMouseMove={onMove} onMouseLeave={onLeave}>
      <div
        ref={innerRef}
        className="relative h-full w-full transition-transform duration-200 [transform-style:preserve-3d] will-change-transform"
        style={{ transitionTimingFunction: 'cubic-bezier(0.22,1,0.36,1)' }}
      >
        {children}
        {glare && (
          <div
            ref={glareRef}
            className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200"
            aria-hidden
          />
        )}
      </div>
    </div>
  );
}
