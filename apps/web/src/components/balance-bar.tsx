'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Coins, Package, RefreshCcw, Sparkles } from 'lucide-react';
import { useWallet } from '@/lib/store';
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
    <div className="sticky top-0 z-30 -mx-6 mb-6 border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-6 backdrop-blur">
      <div className="flex h-14 items-center justify-between">
        <Link href="/" className="text-[15px] font-semibold tracking-tight">
          CrazyCase
        </Link>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-surface-secondary)] px-3 py-1.5 text-sm">
            <Coins className="h-4 w-4 text-[color:var(--color-accent)]" aria-hidden />
            <span className="font-medium tabular-nums">{formatCC(balance)}</span>
            <span className="text-[color:var(--color-label-secondary)]">CC</span>
            <span className="hidden text-xs text-[color:var(--color-label-tertiary)] sm:inline">
              ≈ {ccToUsd(balance)}
            </span>
          </div>

          <Link
            href="/inventory"
            className="flex items-center gap-1.5 rounded-[--radius-sm] px-2 py-1 text-sm text-[color:var(--color-label-secondary)] hover:bg-[color:var(--color-surface-secondary)]"
          >
            <Package className="h-4 w-4" aria-hidden />
            <span>{inventoryCount}</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (confirm('Bakiyeni ve envanterini sıfırlamak istediğine emin misin?')) {
                reset();
              }
            }}
            title="Sıfırla (test için)"
            className="text-[color:var(--color-label-tertiary)] hover:text-[color:var(--color-label-secondary)]"
          >
            <RefreshCcw className="h-4 w-4" aria-hidden />
          </button>

          <span className="hidden items-center gap-1 rounded-full bg-[color:var(--color-accent)]/10 px-2 py-0.5 text-[11px] font-medium text-[color:var(--color-accent)] sm:inline-flex">
            <Sparkles className="h-3 w-3" aria-hidden />
            Free Play
          </span>
        </div>
      </div>
    </div>
  );
}
