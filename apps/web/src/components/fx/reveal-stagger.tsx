'use client';

import { Children, type ReactNode, useEffect, useRef, useState } from 'react';

interface Props {
  children: ReactNode;
  /** ms between each child's reveal. Default 60ms. */
  stagger?: number;
  /** ms total per-child animation. Default 480ms. */
  duration?: number;
  /** Initial Y offset in px. Default 16. */
  offsetY?: number;
  /** Wait until in viewport (IntersectionObserver). Default true. */
  whenVisible?: boolean;
  className?: string;
}

/**
 * Stagger-fade children up from `offsetY` with cubic-bezier ease.
 *
 * Used on hero sections, card grids, list reveals — sets the "page wakes up"
 * tone every navigation. Kept zero-dependency, no framer-motion: just inline
 * CSS animations driven by per-child `animation-delay`.
 *
 * IntersectionObserver pauses the animation until the wrapper enters the
 * viewport so scroll-reveal also works on long pages.
 */
export function RevealStagger({
  children, stagger = 60, duration = 480, offsetY = 16, whenVisible = true, className,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(!whenVisible);

  useEffect(() => {
    if (!whenVisible || visible) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) { setVisible(true); io.disconnect(); break; }
        }
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [whenVisible, visible]);

  const arr = Children.toArray(children);

  return (
    <div ref={ref} className={className}>
      {arr.map((child, i) => (
        <div
          key={i}
          style={{
            opacity: visible ? undefined : 0,
            animation: visible
              ? `cc-reveal-up ${duration}ms cubic-bezier(0.22, 1, 0.36, 1) ${i * stagger}ms both`
              : 'none',
          }}
        >
          {child}
        </div>
      ))}

      <style jsx global>{`
        @keyframes cc-reveal-up {
          0%   { opacity: 0; transform: translateY(var(--cc-reveal-y, ${offsetY}px)); }
          100% { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
