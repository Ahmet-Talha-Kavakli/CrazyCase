'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Volume2, VolumeX, Zap } from 'lucide-react';
import { useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { useWallet } from '@/lib/store';
import { formatUsd } from '@/lib/format';
import type { SkinRarity } from '@/lib/case-opening';
import {
  sfxClick, sfxSpinStart, sfxTick, sfxBuildup, sfxSnap, sfxReveal,
  sfxSell, sfxKeep, getMuted, setMuted, unlockAudio,
} from '../case-audio';
import { SpinReel } from './spin-reel';
import { DropModal } from './drop-modal';
import { ItemsGrid } from './items-grid';
import { ProvablyFairPanel } from './provably-fair-panel';
import { CaseArt } from '../case-art';
import { RARITY_GLOW_RGB, RARITY_ORDER } from '../rarity';
import { FloatingParticles, RevealStagger } from '@/components/fx';

export interface CaseDetailDTO {
  id: string;
  slug: string;
  name: string;
  category: string;
  priceCC: string;
  imageUrl: string;
  colorTheme: string | null;
  description: string | null;
  openCount: string;
  rarityDistribution: Record<SkinRarity, number>;
  items: Array<{
    skinId: string;
    weight: number;
    probability: number;
    skin: {
      id: string;
      name: string;
      weapon: string | null;
      rarity: SkinRarity;
      priceCC: string;
      imageUrl: string | null;
    };
  }>;
}

export interface DropDTO {
  dropId: string;
  batchId: string;
  batchPosition: number;
  skin: {
    id: string;
    name: string;
    weapon: string | null;
    rarity: SkinRarity;
    priceCC: string;
    imageUrl: string | null;
  };
  valueCC: string;
  status: 'pending' | 'demo';
  isDemo: boolean;
  serverSeed: string;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
  reelWinningIndex: number;
  reel: Array<{
    id: string;
    name: string;
    weapon: string | null;
    rarity: SkinRarity;
    priceCC: string;
    imageUrl: string | null;
  }>;
}

type Phase = 'idle' | 'spinning' | 'revealed';

const OPEN_COUNTS = [1, 2, 3, 4, 5] as const;
const SPIN_DURATION_MS = 8500;
const FAST_SPIN_DURATION_MS = 2000;
const REVEAL_DELAY_MS = 400;
const STAGGER_REVEAL_MS = 220;

export function CaseDetail({ cf }: { cf: CaseDetailDTO }) {
  const { isSignedIn } = useUser();
  const router = useRouter();
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);

  const [count, setCount] = useState<(typeof OPEN_COUNTS)[number]>(1);
  const [fast, setFast] = useState(false);
  const [muted, setMutedState] = useState(true);
  const [phase, setPhase] = useState<Phase>('idle');
  const [drops, setDrops] = useState<DropDTO[] | null>(null);
  const [revealed, setRevealed] = useState<boolean[]>([]);
  const [pfOpen, setPfOpen] = useState(false);

  // Auto-open mode (power-user feature)
  const [autoMode, setAutoMode] = useState(false);
  const [autoTarget, setAutoTarget] = useState<number | null>(20); // null = infinite
  const [autoSellThreshold, setAutoSellThreshold] = useState<string>(''); // $X under -> auto-sell, empty = sell all
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoCompleted, setAutoCompleted] = useState(0);
  const autoRunningRef = useRef(false);

  useEffect(() => { initialiseIfNeeded(); setMutedState(getMuted()); }, [initialiseIfNeeded]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const price = BigInt(cf.priceCC);
  const totalCost = price * BigInt(count);
  const insufficientBalance = !isSignedIn ? false : BigInt(balanceCC) < totalCost;
  const spinDuration = fast ? FAST_SPIN_DURATION_MS : SPIN_DURATION_MS;

  // Items grid: pure price desc (most expensive first), regardless of rarity.
  // Users want to see "biggest payouts" not "rarity tiers".
  const sortedItems = useMemo(() => {
    return [...cf.items].sort((a, b) => {
      const pa = BigInt(a.skin.priceCC);
      const pb = BigInt(b.skin.priceCC);
      if (pa === pb) return 0;
      return pb > pa ? 1 : -1;
    });
  }, [cf.items]);

  // Layered case art: top-priced item as the overlay skin, dominant rarity for the glow color.
  const detailOverlaySkin = sortedItems[0] ?? null;
  const detailTopRgb = useMemo(() => {
    let r: SkinRarity = 'milspec';
    for (const candidate of [...RARITY_ORDER].reverse()) {
      if ((cf.rarityDistribution[candidate] ?? 0) > 0) { r = candidate; break; }
    }
    return RARITY_GLOW_RGB[r];
  }, [cf.rarityDistribution]);

  const handleOpen = useCallback(async (demo: boolean) => {
    if (phase !== 'idle') return;
    sfxClick();

    if (!demo) {
      if (!isSignedIn) {
        router.push('/sign-in');
        return;
      }
      // Optimistic debit for snappy UI; refunded on API error.
      // Server-side is the source of truth — it independently re-checks the
      // wallet balance and will reject if the client store has drifted.
      debit(totalCost);
    }

    setPhase('spinning');
    setDrops(null);
    setRevealed([]);

    sfxSpinStart();
    // Buildup ses son ~1.8s'de tetiklenecek (spin-reel'in callback'i ile sync)

    try {
      const res = await fetch(`/api/cases/${cf.slug}/open`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ count, demo }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        // Refund optimistic
        if (!demo) credit(totalCost);
        setPhase('idle');
        alert(data.error ?? `Hata: ${res.status}`);
        return;
      }
      const data = (await res.json()) as { drops: DropDTO[] };
      setDrops(data.drops);
      setRevealed(new Array(data.drops.length).fill(false));
    } catch (err) {
      if (!demo) credit(totalCost);
      setPhase('idle');
      alert(err instanceof Error ? err.message : 'Open failed');
    }
  }, [phase, isSignedIn, debit, credit, totalCost, count, cf.slug, router]);

  const handleSpinDone = useCallback((index: number) => {
    setRevealed((prev) => {
      const next = [...prev];
      next[index] = true;
      return next;
    });
  }, []);

  // Once all drops are revealed -> phase=revealed, audio sweep
  useEffect(() => {
    if (drops === null || revealed.length === 0) return;
    if (!revealed.every(Boolean)) return;
    if (phase === 'revealed') return;

    setPhase('revealed');

    // Fire reveal sounds in order with stagger
    drops.forEach((d, i) => {
      const delay = i * STAGGER_REVEAL_MS + REVEAL_DELAY_MS;
      window.setTimeout(() => {
        sfxReveal(d.skin.rarity);
      }, delay);
    });
  }, [drops, revealed, phase]);

  // ---- Silent API helpers (no audio, no scheduling) ----
  // Used by bulk actions (Sell All / Keep All / Sell Under threshold) so we
  // only play one combined sound instead of N stacked sounds.
  const sellDropApi = useCallback(async (drop: DropDTO) => {
    if (drop.isDemo) return;
    const valueCC = BigInt(drop.valueCC);
    credit(valueCC);
    try {
      const res = await fetch(`/api/cases/drops/${drop.dropId}/sell`, { method: 'POST' });
      if (!res.ok) credit(-valueCC);
    } catch {
      credit(-valueCC);
    }
  }, [credit]);

  const keepDropApi = useCallback(async (drop: DropDTO) => {
    if (drop.isDemo) return;
    try {
      const res = await fetch(`/api/cases/drops/${drop.dropId}/keep`, { method: 'POST' });
      if (res.ok) window.dispatchEvent(new Event('cc-inventory-refresh'));
    } catch { /* ignore */ }
  }, []);

  // ---- Public handlers (single-item buttons) — play sound + call API ----
  const handleSellOne = useCallback((drop: DropDTO) => {
    sfxSell();
    void sellDropApi(drop);
  }, [sellDropApi]);

  const handleKeepOne = useCallback((drop: DropDTO) => {
    sfxKeep();
    void keepDropApi(drop);
  }, [keepDropApi]);

  const resetSession = useCallback(() => {
    setPhase('idle');
    setDrops(null);
    setRevealed([]);
    // Modal kapandıktan sonra sayfayı başa al — kullanıcı ekranın ortasında
    // (drops grid hizasında) kalmasın; ilk girdiği gibi yukarıda olsun.
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // X / Esc / backdrop kapatma — settled olmayanları sessizce envantere ekle.
  const handleCloseAndKeepRest = useCallback((unresolved: DropDTO[]) => {
    sfxKeep();
    for (const d of unresolved) {
      if (d.status === 'pending') void keepDropApi(d);
    }
    resetSession();
  }, [keepDropApi, resetSession]);

  // Bulk: single sound + parallel API calls. The modal handles dismissal
  // itself once all drops are marked settled (auto-dismiss useEffect inside
  // DropModal), so we do NOT call resetSession here — otherwise the smooth
  // scroll-to-top fires twice and gets interrupted.
  const handleSellAll = useCallback(() => {
    if (drops === null) return;
    sfxSell();
    for (const d of drops) {
      if (d.status === 'pending') void sellDropApi(d);
    }
  }, [drops, sellDropApi]);

  const handleKeepAll = useCallback(() => {
    if (drops === null) return;
    sfxKeep();
    for (const d of drops) {
      if (d.status === 'pending') void keepDropApi(d);
    }
  }, [drops, keepDropApi]);

  // "Tekrar aç" — son seansla aynı modda (gerçek/demo) ve aynı x-count ile aç.
  // count state'i resetSession sonrası da korunduğu için handleOpen(count) zaten
  // doğru sayıyı kullanır.
  const handleOpenAgain = useCallback(() => {
    const wasDemo = drops?.[0]?.isDemo ?? false;
    resetSession();
    window.setTimeout(() => void handleOpen(wasDemo), 200);
  }, [drops, handleOpen, resetSession]);

  // ---- Auto-open loop ----
  // Starts a loop that opens, reveals, sells-by-threshold-or-all, then opens
  // again — until target reached or user stops. We drive it from a useEffect
  // watching the phase, with autoRunningRef as the cancellation flag.
  const stopAuto = useCallback(() => {
    autoRunningRef.current = false;
    setAutoRunning(false);
  }, []);

  const startAuto = useCallback(() => {
    if (!isSignedIn) { router.push('/sign-in'); return; }
    if (autoRunning) return;
    autoRunningRef.current = true;
    setAutoRunning(true);
    setAutoCompleted(0);
    // Trigger first open
    if (phase === 'idle') void handleOpen(false);
  }, [autoRunning, phase, handleOpen, isSignedIn, router]);

  // Auto-loop driver: when phase becomes 'revealed' under auto mode, sell &
  // resetSession & trigger the next open (unless target reached or stopped).
  useEffect(() => {
    if (!autoRunningRef.current) return;
    if (phase !== 'revealed' || drops === null) return;

    const threshold = autoSellThreshold.trim() === ''
      ? null
      : (() => {
          try {
            const t = autoSellThreshold.replace(/[^\d.]/g, '');
            const [whole, frac = ''] = t.split('.');
            return BigInt(whole || '0') * 100n + BigInt((frac + '00').slice(0, 2));
          } catch { return null; }
        })();

    // Sell pending drops (under threshold, or all if threshold is null)
    // and keep the others — auto mode prefers selling for liquidity.
    for (const d of drops) {
      if (d.status !== 'pending') continue;
      if (threshold === null || BigInt(d.valueCC) < threshold) {
        // Optimistic credit + API call
        const val = BigInt(d.valueCC);
        credit(val);
        void fetch(`/api/cases/drops/${d.dropId}/sell`, { method: 'POST' }).catch(() => credit(-val));
      } else {
        // Above threshold -> keep
        void fetch(`/api/cases/drops/${d.dropId}/keep`, { method: 'POST' })
          .then((r) => { if (r.ok) window.dispatchEvent(new Event('cc-inventory-refresh')); });
      }
    }

    setAutoCompleted((c) => c + 1);

    // Decide whether to continue
    const willContinue = autoRunningRef.current
      && (autoTarget === null || autoCompleted + 1 < autoTarget);

    if (!willContinue) {
      // Stop the loop
      autoRunningRef.current = false;
      setAutoRunning(false);
      // Leave the modal open so the user sees the last batch
      return;
    }

    // Continue: close modal & open again
    const id = window.setTimeout(() => {
      if (!autoRunningRef.current) return;
      resetSession();
      // small extra delay so resetSession state settles
      window.setTimeout(() => {
        if (autoRunningRef.current) void handleOpen(false);
      }, 80);
    }, 600); // give user a moment to see drops
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, drops]);

  const onMutedToggle = useCallback(() => {
    setMutedState((m) => {
      const next = !m;
      setMuted(next);
      if (!next) unlockAudio();
      return next;
    });
  }, []);

  return (
    <div className="relative flex flex-col gap-6 p-[18px_24px_28px]">
      {/* Top bar — back, fast, mute, PF */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/games/case-opening"
          className="flex items-center gap-1.5 text-[13px] font-semibold transition-colors hover:!text-[color:var(--color-accent)]"
          style={{ color: 'var(--color-label-secondary)' }}
        >
          <ArrowLeft className="size-4" aria-hidden />
          Tüm kasalar
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPfOpen(true)}
            className="flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold transition-colors hover:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-primary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-secondary)',
            }}
          >
            <ShieldCheck className="size-3.5" aria-hidden />
            Provably fair
          </button>
          <button
            type="button"
            onClick={() => { sfxClick(); setFast((f) => !f); }}
            disabled={phase !== 'idle'}
            className="flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold transition-colors disabled:opacity-50"
            style={{
              background: fast ? 'rgba(245,179,0,0.12)' : 'var(--color-surface-primary)',
              borderColor: fast ? '#f5b300' : 'var(--color-border-default)',
              color: fast ? '#a16e00' : 'var(--color-label-secondary)',
            }}
          >
            <Zap className="size-3.5" aria-hidden />
            Hızlı
          </button>
          <button
            type="button"
            onClick={onMutedToggle}
            className="grid size-9 place-items-center rounded-[10px] border"
            style={{
              background: 'var(--color-surface-primary)',
              borderColor: 'var(--color-border-default)',
              color: muted ? 'var(--color-label-tertiary)' : 'var(--color-accent)',
            }}
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      </div>

      {/* Header — case art on the left, meta + actions on the right.
          Wrapped in a RevealStagger so hero + meta fade up on page enter. */}
      <RevealStagger stagger={140}>
        <div className="grid items-center gap-6 lg:grid-cols-[360px_1fr]">
          {/* Case art — Hellcase-style layered + ambient floating particles
              tinted by the dominant rarity. */}
          <div
            className="group relative grid h-[320px] place-items-center overflow-hidden rounded-[18px] border"
            style={{
              background:
                `linear-gradient(135deg, color-mix(in srgb, rgba(${detailTopRgb},1) 14%, var(--color-surface-primary)) 0%, var(--color-surface-primary) 70%)`,
              borderColor: `rgba(${detailTopRgb},0.35)`,
              boxShadow: `0 14px 36px rgba(${detailTopRgb},0.18)`,
            }}
          >
            <FloatingParticles count={16} color={`rgba(${detailTopRgb},0.40)`} size={2.5} />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(ellipse 70% 60% at 50% 45%, rgba(${detailTopRgb},0.30) 0%, transparent 70%)`,
              }}
              aria-hidden
            />
            <CaseArt
              imageUrl={cf.imageUrl}
              name={cf.name}
              colorTheme={cf.colorTheme}
              overlayImageUrl={detailOverlaySkin?.skin.imageUrl ?? null}
              overlayName={detailOverlaySkin?.skin.name ?? null}
              topRgb={detailTopRgb}
              overlayMaxHeight={200}
              overlayMaxWidthPct={75}
            />
          </div>

          {/* Meta + actions */}
          <div className="flex flex-col gap-3">
            <div>
              <h1
                className="uppercase leading-[1.0]"
                style={{
                  color: 'var(--color-label-primary)',
                  fontFamily: 'var(--font-display), sans-serif',
                  fontWeight: 700,
                  fontSize: 48,
                  letterSpacing: '0.01em',
                }}
              >
                {cf.name}
              </h1>
            </div>

          {/* Multi-open seçici */}
          <div
            className="inline-flex w-fit gap-[3px] rounded-[12px] border p-[3px]"
            style={{
              background: 'var(--color-surface-primary)',
              borderColor: 'var(--color-border-default)',
            }}
          >
            {OPEN_COUNTS.map((n) => {
              const active = n === count;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => { sfxClick(); setCount(n); }}
                  disabled={phase !== 'idle'}
                  className="rounded-[9px] px-4 py-2 text-[13px] font-bold tabular-nums transition-colors disabled:opacity-50"
                  style={{
                    background: active ? 'var(--color-accent)' : 'transparent',
                    color: active ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
                  }}
                >
                  {n}×
                </button>
              );
            })}
          </div>

          {/* OPEN buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleOpen(false)}
              disabled={phase !== 'idle' || insufficientBalance}
              className="flex h-[52px] items-center gap-2 rounded-[14px] px-6 text-[15px] font-extrabold uppercase tracking-wider transition-transform active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                background: 'linear-gradient(135deg, #22a06b 0%, #16a34a 50%, #15803d 100%)',
                color: '#fff',
                letterSpacing: '0.06em',
                boxShadow: '0 6px 18px rgba(22,163,74,0.35), 0 0 0 1px rgba(22,163,74,0.40) inset',
              }}
            >
              {insufficientBalance ? 'Bakiye yetersiz' : `Aç · ${formatUsd(totalCost)}`}
            </button>
            <button
              type="button"
              onClick={() => void handleOpen(true)}
              disabled={phase !== 'idle'}
              className="flex h-[52px] items-center rounded-[14px] border px-5 text-[13px] font-bold uppercase tracking-wider transition-colors hover:!border-[color:var(--color-accent)] disabled:opacity-50"
              style={{
                background: 'var(--color-surface-primary)',
                borderColor: 'var(--color-border-default)',
                color: 'var(--color-label-secondary)',
                letterSpacing: '0.06em',
              }}
            >
              Demo aç
            </button>
          </div>

          {/* Auto-open mode (advanced) */}
          <div className="mt-1 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => { sfxClick(); setAutoMode((v) => !v); }}
              className="flex w-fit items-center gap-1.5 text-[11px] font-bold uppercase transition-colors hover:!text-[color:var(--color-accent)]"
              style={{
                color: autoMode ? 'var(--color-accent)' : 'var(--color-label-tertiary)',
                letterSpacing: '0.10em',
              }}
            >
              {autoMode ? '▾' : '▸'} Otomatik açma
            </button>

            {autoMode && (
              <div
                className="flex flex-wrap items-center gap-3 rounded-[12px] border p-3"
                style={{
                  background: 'var(--color-surface-tertiary)',
                  borderColor: 'var(--color-border-default)',
                }}
              >
                {/* Target count */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--color-label-tertiary)', letterSpacing: '0.10em' }}>
                    Adet
                  </span>
                  <div className="flex items-center gap-[2px] rounded-[8px] border p-[2px]" style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}>
                    {[10, 25, 50, 100, null].map((n) => (
                      <button
                        key={String(n)}
                        type="button"
                        onClick={() => { sfxClick(); setAutoTarget(n); }}
                        disabled={autoRunning}
                        className="rounded-[6px] px-2.5 py-1 text-[11px] font-bold tabular-nums transition-colors disabled:opacity-50"
                        style={{
                          background: autoTarget === n ? 'var(--color-accent)' : 'transparent',
                          color: autoTarget === n ? 'var(--color-label-inverted)' : 'var(--color-label-secondary)',
                        }}
                      >
                        {n === null ? '∞' : n}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Auto-sell threshold */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--color-label-tertiary)', letterSpacing: '0.10em' }}>
                    Altını sat
                  </span>
                  <div className="flex items-center rounded-[8px] border px-2" style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}>
                    <span style={{ color: 'var(--color-label-tertiary)' }}>$</span>
                    <input
                      value={autoSellThreshold}
                      onChange={(e) => setAutoSellThreshold(e.target.value.replace(/[^\d.]/g, ''))}
                      placeholder="hepsi"
                      disabled={autoRunning}
                      className="h-7 w-20 bg-transparent text-[12px] font-bold tabular-nums outline-none placeholder:opacity-40"
                      style={{ color: 'var(--color-label-primary)' }}
                    />
                  </div>
                  <span className="text-[9px]" style={{ color: 'var(--color-label-tertiary)' }}>
                    (boş = hepsini sat)
                  </span>
                </div>

                <div className="ml-auto flex items-center gap-2">
                  {autoRunning && (
                    <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--color-accent)' }}>
                      {autoCompleted}{autoTarget !== null ? ` / ${autoTarget}` : ''} açıldı
                    </span>
                  )}
                  {!autoRunning ? (
                    <button
                      type="button"
                      onClick={() => { sfxClick(); startAuto(); }}
                      disabled={!isSignedIn || insufficientBalance || phase !== 'idle'}
                      className="flex h-9 items-center rounded-[8px] px-4 text-[12px] font-extrabold uppercase tracking-wider disabled:opacity-50"
                      style={{
                        background: 'linear-gradient(135deg, #22a06b, #16a34a)',
                        color: '#fff',
                        letterSpacing: '0.06em',
                      }}
                    >
                      Başlat
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { sfxClick(); stopAuto(); }}
                      className="flex h-9 items-center rounded-[8px] px-4 text-[12px] font-extrabold uppercase tracking-wider"
                      style={{
                        background: '#dc2626',
                        color: '#fff',
                        letterSpacing: '0.06em',
                      }}
                    >
                      Durdur
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </RevealStagger>

      {/* Reel area */}
      {phase !== 'idle' && drops !== null && (
        <div className="flex flex-col gap-3">
          {drops.map((d, i) => (
            <SpinReel
              key={`${d.batchId}-${i}`}
              drop={d}
              index={i}
              durationMs={spinDuration}
              startDelayMs={i * 180}
              muted={muted}
              onTick={(velocity) => { void velocity; }}
              onSpinDone={() => handleSpinDone(i)}
              onSnap={() => { sfxSnap(); }}
              onBuildupStart={() => { sfxBuildup((spinDuration / 1000) * 0.32); }}
              onPegTick={(v) => sfxTick(v)}
            />
          ))}
        </div>
      )}

      {/* Items grid */}
      <ItemsGrid items={sortedItems} />

      {/* Provably fair panel */}
      <ProvablyFairPanel
        open={pfOpen}
        onClose={() => setPfOpen(false)}
        caseName={cf.name}
      />

      {/* Drop reveal modal — full-screen, rarity-tiered drama */}
      {phase === 'revealed' && drops !== null && (
        <DropModal
          drops={drops}
          onSellAll={handleSellAll}
          onKeepAll={handleKeepAll}
          onSellOne={handleSellOne}
          onKeepOne={handleKeepOne}
          onOpenAgain={handleOpenAgain}
          onDismiss={resetSession}
          onCloseAndKeepRest={handleCloseAndKeepRest}
        />
      )}
    </div>
  );
}

