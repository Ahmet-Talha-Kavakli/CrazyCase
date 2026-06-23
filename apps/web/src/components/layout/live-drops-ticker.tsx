'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Activity, Sparkles } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@crazycase/ui/lib/cn';
import { formatUsd, rarityColor } from '@/lib/format';

interface LiveDrop {
  id: string;
  playerId: string;
  username: string;
  gameType: string;
  outcomeLabel: string;
  multiplier?: number;
  netCC: string;
  payoutCC: string;
  rarity?: string;
  skinImageUrl?: string;
  timestamp: number;
}

const GAME_LABEL: Record<string, string> = {
  'case-opening': 'Case',
  crash: 'Crash',
  roulette: 'Roulette',
  mines: 'Mines',
  coinflip: 'Coinflip',
  plinko: 'Plinko',
  dice: 'Dice',
  tower: 'Tower',
  wheel: 'Wheel',
};

export function LiveDropsTicker() {
  const [drops, setDrops] = useState<LiveDrop[]>([]);
  const lastSince = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch('/api/live-drops?limit=30');
        if (!response.ok) return;
        const data = (await response.json()) as { drops: LiveDrop[] };
        if (!cancelled && data.drops.length > 0) {
          setDrops(data.drops);
          lastSince.current = data.drops[0]!.timestamp;
        }
      } catch {
        // transient
      }
    };
    void tick();
    const id = setInterval(tick, 1800);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  return (
    <div className="border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)]/60 backdrop-blur">
      <div className="mx-auto flex h-10 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-secondary)]">
          <Activity className="h-3.5 w-3.5 text-[color:var(--color-system-green)]" aria-hidden />
          <span>Canlı kazançlar</span>
          <span className="relative ml-1 inline-flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[color:var(--color-system-green)] opacity-60" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[color:var(--color-system-green)]" />
          </span>
        </div>

        {drops.length === 0 ? (
          <div className="text-[11px] text-[color:var(--color-label-tertiary)]">
            Henüz kazanç yok — ilk olmak için bir oyun aç.
          </div>
        ) : (
          <div className="relative flex-1 overflow-hidden">
            <ul className="flex items-center gap-2 overflow-x-auto pr-4" style={{ scrollbarWidth: 'none' }}>
              {drops.map((drop) => (
                <DropPill key={drop.id} drop={drop} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function DropPill({ drop }: { drop: LiveDrop }) {
  const net = BigInt(drop.netCC);
  const color = drop.rarity ? rarityColor(drop.rarity) : 'var(--color-system-green)';

  return (
    <li>
      <Link
        href={`/games/${drop.gameType}`}
        className={cn(
          'group flex h-7 shrink-0 items-center gap-2 rounded-full border px-2 text-[11px] transition',
          'border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]',
          'hover:border-[color:var(--color-accent)] hover:bg-[color:var(--color-surface-primary)]',
        )}
      >
        <Avatar seed={drop.playerId} name={drop.username} size={18} />
        <span className="hidden truncate text-[color:var(--color-label-secondary)] sm:inline">
          {drop.username}
        </span>
        <span className="text-[color:var(--color-label-tertiary)]">·</span>
        <Badge size="xs" tone="neutral" className="h-4 px-1.5 text-[9px]">
          {GAME_LABEL[drop.gameType] ?? drop.gameType}
        </Badge>
        {drop.skinImageUrl !== undefined && (
          <Image
            src={drop.skinImageUrl}
            alt={drop.outcomeLabel}
            width={20}
            height={14}
            unoptimized
            className="h-3.5 w-auto"
            style={{ filter: `drop-shadow(0 1px 2px ${color}66)` }}
          />
        )}
        <span className="truncate font-medium" style={{ color }}>
          {drop.outcomeLabel}
        </span>
        <span className="text-[color:var(--color-label-tertiary)]">·</span>
        <span className="font-semibold tabular-nums text-[color:var(--color-system-green)]">
          +{formatUsd(net)}
        </span>
        <Sparkles className="hidden h-3 w-3 text-[color:var(--color-accent)] opacity-0 transition group-hover:opacity-100 sm:inline" aria-hidden />
      </Link>
    </li>
  );
}
