'use client';

import { Users, Skull, Trophy, Bot, Cpu } from 'lucide-react';
import { formatUsd } from '@/lib/format';
import { cn } from '@crazycase/ui/lib/cn';

export interface LiveBettor {
  playerId: string;
  username: string;
  avatarColor: string;
  isBot: boolean;
  betCC: string;
  cellIndex: number;
  isAutoBet: boolean;
  multiplier: number;
  busted: boolean;
  payoutCC: string;
  settled: boolean;
  mode?: 'cc' | 'skin';
  wonSkin?: {
    id: string;
    inventoryId: string;
    name: string;
    imageUrl: string;
    rarity: string;
    priceCC: string;
  } | null;
}

interface Props {
  bettors: LiveBettor[];
  selfPlayerId: string | null;
}

export function LavaLiveBettors({ bettors, selfPlayerId }: Props) {
  const sorted = [...bettors].sort((a, b) => {
    if (a.busted && !b.busted) return 1;
    if (!a.busted && b.busted) return -1;
    return BigInt(b.betCC) > BigInt(a.betCC) ? 1 : -1;
  });

  return (
    <div className="flex h-full flex-col rounded-2xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] shadow-sm">
      <div className="flex items-center justify-between border-b border-[var(--color-separator)] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-label-primary)]">
          <Users className="h-3.5 w-3.5 text-[var(--color-label-secondary)]" />
          Oyuncular
        </div>
        <span className="text-[11px] text-[var(--color-label-tertiary)]">
          {bettors.length} kişi
        </span>
      </div>
      <div className="flex-1 overflow-y-auto">
        {sorted.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 py-5 text-center text-[11px] text-[var(--color-label-tertiary)]">
            Bu round'da henüz oyuncu yok
          </div>
        ) : (
          <ul className="max-h-60 divide-y divide-[var(--color-separator)] overflow-y-auto">
            {sorted.map((b) => {
              const isSelf = b.playerId === selfPlayerId;
              return (
                <li
                  key={b.playerId}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-1.5 transition-colors',
                    b.busted && 'bg-[var(--color-loss-soft)]',
                    !b.busted && b.settled && 'bg-[var(--color-win-soft)]',
                    isSelf && !b.busted && !b.settled && 'bg-[var(--color-accent-soft)]',
                  )}
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white shadow-sm"
                    style={{ backgroundColor: b.avatarColor }}
                  >
                    {b.isAutoBet ? (
                      <Cpu className="h-3 w-3" />
                    ) : (
                      b.username.slice(0, 2).toUpperCase()
                    )}
                  </span>
                  <div className="flex flex-1 flex-col leading-tight">
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--color-label-primary)]">
                      {isSelf ? `${b.username} (sen)` : b.username}
                      {b.isBot && <Bot className="h-2.5 w-2.5 text-[var(--color-label-tertiary)]" />}
                    </span>
                    <span className="text-[10px] text-[var(--color-label-tertiary)]">
                      {formatUsd(BigInt(b.betCC))}
                    </span>
                  </div>
                  <div className="flex flex-col items-end leading-tight">
                    {b.busted ? (
                      <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--color-loss)]">
                        <Skull className="h-3 w-3" /> Yandı
                      </span>
                    ) : b.settled ? (
                      <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--color-win)]">
                        <Trophy className="h-3 w-3" /> {b.multiplier.toFixed(2)}×
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-[var(--color-label-secondary)]">
                        Bekliyor
                      </span>
                    )}
                    {b.settled && !b.busted && (
                      <span className="text-[10px] text-[var(--color-win)]">
                        +{formatUsd(BigInt(b.payoutCC) - BigInt(b.betCC))}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
