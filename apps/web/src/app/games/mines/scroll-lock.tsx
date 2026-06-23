'use client';

import { useEffect } from 'react';

/**
 * Kilitler `body.overflow` mounted iken — Mines sayfası viewport'a sığsın,
 * sayfa-düzeyi scroll olmasın. Header + sidebar normal akar.
 */
export function MinesScrollLock(): null {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return null;
}
