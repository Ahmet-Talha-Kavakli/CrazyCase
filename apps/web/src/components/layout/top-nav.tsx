'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { Coins, Package, RefreshCcw, Sparkles, Box, ShieldCheck } from 'lucide-react';
import { useWallet } from '@/lib/store';
import { Badge } from '@/components/ui/badge';
import { ccToUsd, formatCC } from '@/lib/format';
import { cn } from '@crazycase/ui/lib/cn';

const NAV_LINKS = [
  { href: '/', label: 'Ana sayfa' },
  { href: '/games/case-opening', label: 'Oyunlar', match: '/games' },
  { href: '/battle-pass', label: 'Battle Pass' },
  { href: '/quests', label: 'Görevler' },
  { href: '/leaderboards', label: 'Liderlik' },
  { href: '/rewards', label: 'Ödüller' },
  { href: '/vip', label: 'VIP' },
  { href: '/inventory', label: 'Envanter' },
  { href: '/profile', label: 'Profil' },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const balanceCC = useWallet((s) => s.balanceCC);
  const inventoryCount = useWallet((s) => s.inventory.length);
  const reset = useWallet((s) => s.reset);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  const balance = BigInt(balanceCC);

  return (
    <header className="sticky top-0 z-30 border-b border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2 text-[17px] font-semibold tracking-tight">
            <Box className="h-5 w-5 text-[color:var(--color-accent)]" aria-hidden />
            <span className="text-[color:var(--color-label-primary)]">Crazy</span>
            <span className="text-[color:var(--color-accent)]">Case</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => {
              const matchPath = 'match' in link ? link.match : link.href;
              const active =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === matchPath || pathname.startsWith(`${matchPath}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'rounded-[--radius-sm] px-3 py-1.5 text-[14px] transition-colors',
                    active
                      ? 'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-primary)]'
                      : 'text-[color:var(--color-label-secondary)] hover:bg-[color:var(--color-surface-secondary)] hover:text-[color:var(--color-label-primary)]',
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 rounded-[--radius-md] bg-[color:var(--color-surface-tertiary)] px-3.5 py-2 shadow-[var(--shadow-sm)] sm:flex">
            <Coins className="h-4 w-4 text-[color:var(--color-accent)]" aria-hidden />
            <span className="text-[14px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
              {formatCC(balance)}
            </span>
            <span className="text-[11px] text-[color:var(--color-label-tertiary)]">CC</span>
            <span className="text-[11px] text-[color:var(--color-label-tertiary)]">
              · {ccToUsd(balance)}
            </span>
          </div>

          <Link
            href="/inventory"
            aria-label="Envanter"
            className="relative flex h-10 items-center gap-1.5 rounded-[--radius-md] px-3 text-sm text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-tertiary)]"
          >
            <Package className="h-4 w-4" aria-hidden />
            <span className="tabular-nums">{inventoryCount}</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (confirm('Bakiyeni ve envanterini sıfırlamak istediğine emin misin?')) reset();
            }}
            title="Sıfırla"
            className="hidden h-10 rounded-[--radius-md] px-2.5 text-[color:var(--color-label-tertiary)] transition hover:bg-[color:var(--color-surface-tertiary)] hover:text-[color:var(--color-label-secondary)] sm:inline-flex sm:items-center"
          >
            <RefreshCcw className="h-4 w-4" aria-hidden />
          </button>

          <Badge size="sm" tone="accent" className="hidden gap-1.5 lg:inline-flex">
            <Sparkles className="h-3 w-3" aria-hidden />
            Free Play
          </Badge>
        </div>
      </div>
    </header>
  );
}
