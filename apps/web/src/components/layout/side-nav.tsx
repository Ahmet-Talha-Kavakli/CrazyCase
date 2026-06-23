'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Award, Box, ChevronLeft, ChevronRight, Crown, Gift, Home,
  Package, Plus, ScrollText, Sparkles, Trophy, type LucideIcon,
} from 'lucide-react';
import { SignedIn, SignedOut, useUser } from '@clerk/nextjs';
import { useWallet } from '@/lib/store';
import { formatUsd } from '@/lib/format';
import { NavGamesMenu } from './nav-games-menu';

/**
 * Right-rail vertical navigation with collapse toggle.
 *
 * Two widths:
 *   - Expanded: 260px — full labels, big balance pill, full Yatır CTA
 *   - Collapsed: 64px — icon-only rail (Discord/Slack pattern)
 *
 * Width is broadcast to the rest of the layout via the `--cc-nav-w` CSS
 * variable on <body>, which `body { padding-right: var(--cc-nav-w) }` (root
 * layout) reads to reserve space.
 *
 * No persistence — collapse state resets to expanded on every page load,
 * per product spec.
 */

interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
  match?: string;
}

const NAV_LINKS: readonly NavLink[] = [
  { href: '/',             label: 'Ana sayfa',  icon: Home },
  { href: '/battle-pass',  label: 'Battle Pass', icon: Award },
  { href: '/quests',       label: 'Görevler',    icon: ScrollText },
  { href: '/leaderboards', label: 'Liderlik',    icon: Trophy },
  { href: '/rewards',      label: 'Ödüller',     icon: Gift },
  { href: '/bonuses',      label: 'Bonuslar',    icon: Sparkles },
  { href: '/vip',          label: 'VIP',         icon: Crown },
];

const W_EXPANDED = 260;
const W_COLLAPSED = 64;

export function SideNav() {
  const pathname = usePathname();
  const { isSignedIn } = useUser();
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const setBalance = useWallet((s) => s.setBalance);
  const balanceCC = useWallet((s) => s.balanceCC);
  const inventoryCount = useWallet((s) => s.inventory.length);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => { initialiseIfNeeded(); }, [initialiseIfNeeded]);

  // Broadcast width as CSS var so <body> reserves the right amount of space.
  // Only applies at the lg breakpoint and above (matches the aside's `lg:flex`).
  useEffect(() => {
    const apply = () => {
      const w = window.innerWidth >= 1024
        ? (collapsed ? W_COLLAPSED : W_EXPANDED)
        : 0;
      document.body.style.setProperty('--cc-nav-w', `${w}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    return () => {
      window.removeEventListener('resize', apply);
      document.body.style.removeProperty('--cc-nav-w');
    };
  }, [collapsed]);

  // DB wallet sync (signed-in only).
  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    const fetcher = async () => {
      try {
        const res = await fetch('/api/wallet/me', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { balanceCC: string };
        if (cancelled) return;
        try { setBalance(BigInt(data.balanceCC)); } catch { /* ignore */ }
      } catch { /* transient */ }
    };
    void fetcher();
    const id = setInterval(fetcher, 6000);
    return () => { cancelled = true; clearInterval(id); };
  }, [isSignedIn, setBalance]);

  const balance = BigInt(balanceCC);
  const gamesActive = pathname === '/games' || pathname.startsWith('/games/');
  const isActive = (link: NavLink): boolean => {
    if (link.href === '/') return pathname === '/';
    const match = link.match ?? link.href;
    return pathname === match || pathname.startsWith(`${match}/`);
  };

  return (
    <>
      {/* Floating toggle — sticks to the sidebar's outer (left) edge, vertically
          centred. Lives OUTSIDE the <aside> so the sidebar's overflow-x-hidden
          doesn't clip it. Position tracks the live sidebar width. */}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
        title={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
        className="fixed top-1/2 z-50 hidden size-7 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-[0_4px_14px_rgba(34,197,94,0.50)] transition-all duration-300 hover:scale-110 active:scale-95 lg:flex"
        style={{
          // Sidebar lives flush to the right edge with width W. Button sits
          // half-on, half-off the left edge: right = W - 14 (half of size-7).
          right: (collapsed ? W_COLLAPSED : W_EXPANDED) - 14,
          background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)',
          transitionTimingFunction: 'cubic-bezier(0.22,1,0.36,1)',
        }}
      >
        <ChevronLeft
          size={14}
          strokeWidth={3}
          className="transition-transform duration-300"
          style={{ transform: collapsed ? 'rotate(180deg)' : 'rotate(0)' }}
        />
      </button>

      <aside
        className="fixed right-0 top-0 z-40 hidden h-screen shrink-0 flex-col gap-5 overflow-y-auto overflow-x-hidden border-l py-5 transition-[width] duration-300 lg:flex"
        style={{
          width: collapsed ? W_COLLAPSED : W_EXPANDED,
          paddingLeft: collapsed ? 8 : 16,
          paddingRight: collapsed ? 8 : 16,
          background: 'var(--color-surface-primary)',
          borderColor: 'var(--color-separator)',
          transitionTimingFunction: 'cubic-bezier(0.22,1,0.36,1)',
        }}
        aria-label="Yan menü"
        aria-expanded={!collapsed}
      >
        {/* Top row — logo only (toggle moved to floating edge button) */}
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'justify-start'} gap-2`}>
          <Link
            href="/"
            className={`flex items-center gap-2 py-1 text-[18px] font-bold tracking-[-0.01em] ${collapsed ? 'px-0' : 'px-2'}`}
            aria-label="Anasayfa"
          >
            <Box className="size-5 shrink-0" style={{ color: 'var(--color-accent)' }} aria-hidden />
            {!collapsed && (
              <>
                <span style={{ color: 'var(--color-label-primary)' }}>Crazy</span>
                <span style={{ color: 'var(--color-accent)' }}>Case</span>
              </>
            )}
          </Link>
        </div>

      {/* Wallet block */}
      <SignedIn>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <Link
              href="/wallet"
              aria-label={`Bakiye ${formatUsd(balance)}`}
              title={`Bakiye ${formatUsd(balance)}`}
              className="flex size-10 items-center justify-center rounded-full border text-[11px] font-extrabold tabular-nums"
              style={{
                background: 'var(--color-surface-tertiary)',
                borderColor: 'var(--color-border-default)',
                color: 'var(--color-label-primary)',
              }}
            >
              $
            </Link>
            <Link
              href="/wallet"
              aria-label="Yatır"
              title="Yatır"
              className="flex size-10 items-center justify-center rounded-full text-white shadow-[0_4px_12px_rgba(34,197,94,0.40)] transition-transform hover:scale-110"
              style={{ background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' }}
            >
              <Plus size={16} strokeWidth={3} />
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Link
              href="/wallet"
              className="group flex flex-col gap-0.5 rounded-[14px] border p-3 transition-colors hover:bg-[color:var(--color-surface-secondary)]"
              style={{
                background: 'var(--color-surface-tertiary)',
                borderColor: 'var(--color-border-default)',
              }}
              aria-label={`Bakiye ${formatUsd(balance)} — cüzdan`}
            >
              <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em]"
                style={{ color: 'var(--color-label-tertiary)' }}>
                Bakiye
                <ChevronRight size={12} className="transition-transform group-hover:translate-x-0.5" />
              </span>
              <span
                key={balance.toString()}
                className="text-[22px] font-extrabold tabular-nums leading-tight"
                style={{
                  color: 'var(--color-label-primary)',
                  animation: 'cc-balance-pop 320ms cubic-bezier(0.34,1.56,0.64,1)',
                }}
              >
                {formatUsd(balance)}
              </span>
              <style jsx>{`
                @keyframes cc-balance-pop {
                  0%   { transform: scale(1); }
                  40%  { transform: scale(1.08); }
                  100% { transform: scale(1); }
                }
              `}</style>
            </Link>

            <Link
              href="/wallet"
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-[12px] text-[14px] font-extrabold text-white shadow-[0_4px_12px_rgba(34,197,94,0.35)] transition-transform hover:scale-[1.02] active:scale-[0.98]"
              style={{ background: 'linear-gradient(135deg, #22c55e 0%, #15803d 100%)' }}
            >
              <Plus size={15} strokeWidth={3} /> Yatır
            </Link>
          </div>
        )}
      </SignedIn>

      {/* Primary nav */}
      <nav className="flex flex-col gap-0.5" aria-label="Birincil gezinme">
        <NavRow
          href="/games"
          icon={Box}
          active={gamesActive}
          label="Oyunlar"
          collapsed={collapsed}
          trailing={!collapsed ? <NavGamesMenu active={gamesActive} /> : undefined}
        />
        {NAV_LINKS.map((link) => (
          <NavRow
            key={link.href}
            href={link.href}
            icon={link.icon}
            active={isActive(link)}
            label={link.label}
            collapsed={collapsed}
          />
        ))}
      </nav>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Footer: inventory + avatar OR sign-in CTAs */}
      <div className="flex flex-col gap-1.5">
        <SignedIn>
          <Link
            href="/inventory"
            aria-label="Envanter"
            title={collapsed ? 'Envanter' : undefined}
            className={`relative flex items-center rounded-[10px] py-2 text-[13px] font-semibold transition-colors hover:bg-[color:var(--color-surface-tertiary)] ${
              collapsed ? 'justify-center px-2' : 'gap-3 px-3'
            }`}
            style={{ color: 'var(--color-label-secondary)' }}
          >
            <Package size={16} className="shrink-0" />
            {!collapsed && <span className="flex-1">Envanter</span>}
            {inventoryCount > 0 && (
              <span
                className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold tabular-nums text-white ${
                  collapsed ? 'absolute -right-1 -top-1' : ''
                }`}
                style={{ background: 'var(--color-accent)' }}
              >
                {inventoryCount > 99 ? '99+' : inventoryCount}
              </span>
            )}
          </Link>

          <AccountLink collapsed={collapsed} />
        </SignedIn>

        <SignedOut>
          {collapsed ? (
            <>
              <Link
                href="/sign-up"
                aria-label="Kayıt ol"
                title="Kayıt ol"
                className="flex size-10 items-center justify-center rounded-full text-white shadow-[var(--shadow-sm)]"
                style={{ background: 'var(--color-accent)' }}
              >
                <Plus size={16} strokeWidth={3} />
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/sign-up"
                className="flex h-11 items-center justify-center rounded-[12px] text-[14px] font-extrabold text-white shadow-[var(--shadow-sm)]"
                style={{ background: 'var(--color-accent)' }}
              >
                Kayıt ol
              </Link>
              <Link
                href="/sign-in"
                className="flex h-10 items-center justify-center rounded-[10px] border text-[13px] font-semibold transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
                style={{
                  borderColor: 'var(--color-border-default)',
                  color: 'var(--color-label-secondary)',
                }}
              >
                Giriş yap
              </Link>
            </>
          )}
        </SignedOut>
      </div>
    </aside>
    </>
  );
}

/* ─────── Single nav row — icon + label, active surface highlight ─────── */

function NavRow({
  href, icon: Icon, label, active, collapsed, trailing,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active: boolean;
  collapsed: boolean;
  trailing?: React.ReactNode;
}) {
  // If a trailing slot is provided we don't render a Link directly — the
  // trailing element (e.g. NavGamesMenu) owns interaction. We still keep the
  // visual style so it sits flush with the other rows.
  if (trailing !== undefined) {
    return (
      <div
        className={`flex items-center rounded-[10px] py-2 text-[13px] font-semibold transition-colors ${
          collapsed ? 'justify-center px-2' : 'gap-3 px-3'
        }`}
        style={{
          background: active ? 'var(--color-surface-tertiary)' : 'transparent',
          color: active ? 'var(--color-label-primary)' : 'var(--color-label-secondary)',
        }}
      >
        <Icon size={16} aria-hidden />
        {!collapsed && <span className="flex-1">{label}</span>}
        {!collapsed && trailing}
      </div>
    );
  }
  return (
    <Link
      href={href}
      aria-label={label}
      title={collapsed ? label : undefined}
      className={`flex items-center rounded-[10px] py-2 text-[13px] font-semibold transition-colors hover:bg-[color:var(--color-surface-tertiary)] ${
        collapsed ? 'justify-center px-2' : 'gap-3 px-3'
      }`}
      style={{
        background: active ? 'var(--color-surface-tertiary)' : 'transparent',
        color: active ? 'var(--color-label-primary)' : 'var(--color-label-secondary)',
      }}
    >
      <Icon size={16} aria-hidden />
      {!collapsed && <span>{label}</span>}
    </Link>
  );
}

/**
 * Small avatar + "Hesap" link tile shown at the bottom of the side-nav
 * when the user is signed in. Plain Link → /profile (the full account/profile
 * page). We don't use Clerk's UserButton here because it captures clicks and
 * would prevent the Link from navigating.
 */
function AccountLink({ collapsed }: { collapsed: boolean }) {
  const { user } = useUser();
  const initial = (user?.username ?? user?.firstName ?? user?.primaryEmailAddress?.emailAddress ?? '?')
    .slice(0, 1)
    .toUpperCase();
  const imageUrl = user?.imageUrl;

  return (
    <Link
      href="/profile"
      aria-label="Hesap"
      title="Hesap"
      className={`mt-1 flex items-center rounded-[10px] border py-2 transition-colors hover:border-white/30 ${
        collapsed ? 'justify-center px-1' : 'gap-3 px-2'
      }`}
      style={{
        background: 'var(--color-surface-tertiary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      <span
        className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full text-[13px] font-semibold"
        style={{ background: 'var(--color-accent)', color: '#06241b' }}
      >
        {imageUrl !== undefined ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </span>
      {!collapsed && (
        <span className="text-[12px] font-semibold" style={{ color: 'var(--color-label-secondary)' }}>
          Hesap
        </span>
      )}
    </Link>
  );
}
