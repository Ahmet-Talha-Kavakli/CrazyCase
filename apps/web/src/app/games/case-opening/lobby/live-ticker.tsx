'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { SkinRarity, RecentDropTickerItem } from '@/lib/case-opening';
import { formatUsd } from '@/lib/format';
import { RARITY_COLOR, RARITY_GLOW_RGB, isBigWin } from '../rarity';

interface Props {
  initialDrops: RecentDropTickerItem[];
}

const POLL_MS = 6000;
const SCROLL_PX_PER_SEC = 60;

export function LiveTicker({ initialDrops }: Props) {
  const [drops, setDrops] = useState(initialDrops);

  useEffect(() => {
    let cancelled = false;
    const fetcher = async () => {
      try {
        const res = await fetch('/api/cases/recent-drops?limit=30', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { drops: RecentDropTickerItem[] };
        if (!cancelled) setDrops(data.drops);
      } catch {
        // transient
      }
    };
    const id = setInterval(fetcher, POLL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // Render the strip twice so the marquee scroll is seamless.
  const display = drops.length > 0 ? [...drops, ...drops] : [];

  return (
    <div
      className="relative overflow-hidden rounded-[12px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
        height: 78,
      }}
    >
      {/* Edge fade left/right */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24"
        style={{ background: 'linear-gradient(to right, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24"
        style={{ background: 'linear-gradient(to left, var(--color-surface-primary), transparent)' }}
        aria-hidden
      />

      {/* Left label */}
      <div
        className="absolute left-3 top-1/2 z-20 flex -translate-y-1/2 items-center gap-1.5 rounded-[6px] border px-2 py-1 text-[9px] font-bold uppercase tabular-nums"
        style={{
          background: 'var(--color-surface-tertiary)',
          borderColor: 'var(--color-border-default)',
          color: 'var(--color-label-secondary)',
          letterSpacing: '0.10em',
        }}
      >
        <span
          className="inline-block size-[6px] rounded-full"
          style={{ background: 'var(--color-accent)', boxShadow: '0 0 6px var(--color-accent)' }}
        />
        Canlı
      </div>

      {drops.length === 0 ? (
        <div
          className="flex h-full items-center justify-center text-[12px]"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          Henüz açma yok — ilk olmak ister misin?
        </div>
      ) : (
        <Marquee count={display.length}>
          {display.map((d, i) => (
            <TickerItem key={`${d.dropId}-${i}`} drop={d} />
          ))}
        </Marquee>
      )}
    </div>
  );
}

function Marquee({ children, count }: { children: React.ReactNode; count: number }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [duration, setDuration] = useState<number>(60);

  useEffect(() => {
    const el = trackRef.current;
    if (el === null) return;
    // Compute duration from rendered width / speed.
    const w = el.scrollWidth;
    setDuration(Math.max(20, w / 2 / SCROLL_PX_PER_SEC));
  }, [count]);

  return (
    <div
      ref={trackRef}
      className="flex h-full items-center gap-3 pl-[120px] pr-[80px]"
      style={{
        width: 'max-content',
        animation: `case-ticker-marquee ${duration}s linear infinite`,
      }}
    >
      {children}
      <style jsx>{`
        @keyframes case-ticker-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
      `}</style>
    </div>
  );
}

function TickerItem({ drop }: { drop: RecentDropTickerItem }) {
  const rarity = drop.skinRarity as SkinRarity;
  const big = isBigWin(rarity);
  const color = RARITY_COLOR[rarity];
  const rgb = RARITY_GLOW_RGB[rarity];
  const valueCC = BigInt(drop.valueCC);

  return (
    <Link
      href={`/games/case-opening/${drop.caseSlug}`}
      className="group relative flex h-[58px] shrink-0 items-center gap-2 rounded-[10px] border px-2.5 transition-transform hover:-translate-y-0.5"
      style={{
        background: `linear-gradient(135deg, rgba(${rgb}, 0.12) 0%, var(--color-surface-tertiary) 60%)`,
        borderColor: big ? color : 'var(--color-border-subtle)',
        boxShadow: big ? `0 4px 14px rgba(${rgb}, 0.30)` : 'none',
      }}
    >
      <div
        className="grid size-[44px] shrink-0 place-items-center rounded-[7px]"
        style={{
          background: `radial-gradient(circle at center, rgba(${rgb}, 0.30), transparent 70%)`,
        }}
      >
        {drop.skinImageUrl !== null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={drop.skinImageUrl}
            alt=""
            className="max-h-[42px] max-w-[42px] object-contain"
            loading="lazy"
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-0.5 leading-tight">
        <span
          className="text-[10px] font-semibold"
          style={{ color: 'var(--color-label-secondary)' }}
        >
          {drop.username}
        </span>
        <span
          className="max-w-[160px] truncate text-[11px] font-bold"
          style={{ color: 'var(--color-label-primary)' }}
        >
          {drop.skinName}
        </span>
        <span
          className="text-[11px] font-extrabold tabular-nums"
          style={{ color }}
        >
          {formatUsd(valueCC)}
        </span>
      </div>
    </Link>
  );
}
