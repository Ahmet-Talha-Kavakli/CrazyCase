'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Coins, Package, RefreshCcw, Sparkles } from 'lucide-react';
import { useWallet } from '@/lib/store';
import { Badge } from '@/components/ui/badge';
import { ccToUsd, formatCC } from '@/lib/format';

export function BalanceBar() {
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const balanceCC = useWallet((s) => s.balanceCC);
  const inventoryCount = useWallet((s) => s.inventory.length);
  const reset = useWallet((s) => s.reset);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  const balance = BigInt(balanceCC);

  return (
    <div className="sticky top-0 z-30 -mx-6 mb-8 border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-6 backdrop-blur-xl backdrop-saturate-150">
      <div className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="text-[17px] font-semibold tracking-tight">
          <span className="text-[color:var(--color-label-primary)]">Crazy</span>
          <span className="text-[color:var(--color-accent)]">Case</span>
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-[--radius-md] bg-[color:var(--color-surface-tertiary)] px-3.5 py-2 text-sm shadow-[var(--shadow-sm)]">
            <Coins className="h-4 w-4 text-[color:var(--color-accent)]" aria-hidden />
            <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
              {formatCC(balance)}
            </span>
            <span className="text-[12px] text-[color:var(--color-label-tertiary)]">CC</span>
            <span className="hidden text-[11px] text-[color:var(--color-label-tertiary)] sm:inline">
              · {ccToUsd(balance)}
            </span>
          </div>

          <Link
            href="/inventory"
            className="flex items-center gap-1.5 rounded-[--radius-md] px-3 py-2 text-sm text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-tertiary)]"
          >
            <Package className="h-4 w-4" aria-hidden />
            <span className="tabular-nums">{inventoryCount}</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (confirm('Bakiyeni ve envanterini sıfırlamak istediğine emin misin?')) {
                reset();
              }
            }}
            title="Sıfırla"
            className="rounded-[--radius-md] p-2 text-[color:var(--color-label-tertiary)] hover:bg-[color:var(--color-surface-tertiary)] hover:text-[color:var(--color-label-secondary)]"
          >
            <RefreshCcw className="h-4 w-4" aria-hidden />
          </button>

          <Badge size="sm" tone="accent" className="hidden sm:inline-flex">
            <Sparkles className="h-3 w-3" aria-hidden />
            Free Play
          </Badge>
        </div>
      </div>
    </div>
  );
}
