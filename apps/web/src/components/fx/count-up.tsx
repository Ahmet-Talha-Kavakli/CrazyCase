'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  value: number;
  /** Total animation duration. Default 900ms. */
  durationMs?: number;
  /** Decimal places to preserve. Default 0. */
  decimals?: number;
  /** Prefix (e.g. "$"). */
  prefix?: string;
  /** Suffix (e.g. "×"). */
  suffix?: string;
  /** Locale for grouping separators. Default 'en-US'. */
  locale?: string;
  className?: string;
}

/**
 * Animated count-up that interpolates from previous value to new value using
 * easeOutCubic. Re-runs on every prop change, so dynamic data (balance, XP,
 * pot total) animates without external state.
 */
export function CountUp({
  value, durationMs = 900, decimals = 0, prefix, suffix, locale = 'en-US', className,
}: Props) {
  const [display, setDisplay] = useState(value);
  const fromRef = useRef(value);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    fromRef.current = display;
    startRef.current = null;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

    const tick = (now: number) => {
      if (startRef.current === null) startRef.current = now;
      const t = Math.min(1, (now - startRef.current) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(fromRef.current + (value - fromRef.current) * eased);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, durationMs]);

  const formatted = display.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={className}>
      {prefix}{formatted}{suffix}
    </span>
  );
}
