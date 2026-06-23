'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, X, Check } from 'lucide-react';
import { formatUsd } from '@/lib/format';
import { RARITY_COLOR, RARITY_GLOW_RGB, RARITY_LABEL, RARITY_TIER, isBigWin, isJackpot } from '../rarity';
import type { DropDTO } from './case-detail';

interface Props {
  drops: DropDTO[];
  onSellAll: () => void;
  onKeepAll: () => void;
  onSellOne: (drop: DropDTO) => void;
  onKeepOne: (drop: DropDTO) => void;
  onOpenAgain: () => void;
  /** Called when modal should dismiss WITHOUT touching unresolved drops (e.g. after all items already settled). */
  onDismiss: () => void;
  /** Called when user closes via X / Escape / backdrop — should auto-keep any unresolved drops. */
  onCloseAndKeepRest: (unresolved: DropDTO[]) => void;
}

type SettlementMap = Record<string, 'sold' | 'kept' | undefined>;

/**
 * Full-screen drop reveal modal.
 *
 * Closing behavior:
 *  - X / Escape / backdrop click → auto-keep any unresolved drops (envantere).
 *  - Bulk "Hepsini sat/sakla" → call bulk handler, then dismiss.
 *  - Once every drop is settled (per-item or bulk) → auto-dismiss.
 *
 * Per-item Sell/Keep buttons update UI optimistically — the row flips into a
 * "settled" state instantly so the user gets immediate feedback while the
 * API call resolves in the background. Audio fires synchronously on click.
 */
export function DropModal({
  drops, onSellAll, onKeepAll,
  onSellOne, onKeepOne, onOpenAgain, onDismiss, onCloseAndKeepRest,
}: Props) {
  const [settled, setSettled] = useState<SettlementMap>({});
  const isSingle = drops.length === 1;

  const total = useMemo(() => {
    let v = 0n;
    for (const d of drops) v += BigInt(d.valueCC);
    return v;
  }, [drops]);

  const isDemo = drops[0]?.isDemo ?? false;

  const bestDrop = useMemo(() => {
    let best = drops[0]!;
    let bestV = 0n;
    for (const d of drops) {
      const v = BigInt(d.valueCC);
      if (v > bestV) { bestV = v; best = d; }
    }
    return best;
  }, [drops]);

  const tier = RARITY_TIER[bestDrop.skin.rarity];
  const bigWin = isBigWin(bestDrop.skin.rarity);
  const jackpot = isJackpot(bestDrop.skin.rarity);
  const bestColor = RARITY_COLOR[bestDrop.skin.rarity];
  const bestRgb = RARITY_GLOW_RGB[bestDrop.skin.rarity];

  // Lock body scroll while modal is open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // X / Escape / backdrop: auto-keep all unresolved drops to inventory, then dismiss.
  const handleClose = () => {
    const unresolved = drops.filter((d) => d.status === 'pending' && settled[d.dropId] === undefined);
    if (unresolved.length > 0) {
      onCloseAndKeepRest(unresolved);
    } else {
      onDismiss();
    }
  };

  // Close on Escape — same auto-keep semantics as the X button.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') handleClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drops, settled]);

  // Auto-dismiss once every pending drop has been settled (sold or kept).
  // 320ms delay lets the "Satıldı/Saklandı" badge animation play before close.
  useEffect(() => {
    const pending = drops.filter((d) => d.status === 'pending');
    if (pending.length === 0) return;
    const allDone = pending.every((d) => settled[d.dropId] !== undefined);
    if (!allDone) return;
    const id = window.setTimeout(() => onDismiss(), 320);
    return () => window.clearTimeout(id);
  }, [drops, settled, onDismiss]);

  // Optimistic per-item Sell/Keep — instant UI feedback, API runs in background
  function sellOneOptimistic(drop: DropDTO) {
    if (settled[drop.dropId] !== undefined) return;
    setSettled((s) => ({ ...s, [drop.dropId]: 'sold' }));
    onSellOne(drop);
  }
  function keepOneOptimistic(drop: DropDTO) {
    if (settled[drop.dropId] !== undefined) return;
    setSettled((s) => ({ ...s, [drop.dropId]: 'kept' }));
    onKeepOne(drop);
  }

  // Pick an AI-generated backdrop that matches the rarity tier of the best
  // drop. Lower tiers get no backdrop (just the dimmed radial gradient).
  // Contraband+ uses the gold vault; covert the red burst; classified the
  // pink shafts; restricted the purple smoke; milspec the cyber blue grid.
  const rarityBackdrop: string | null = jackpot
    ? '/scenes/rarity-contraband-vault.jpg'
    : tier >= 5 // covert
      ? '/scenes/rarity-covert-burst.jpg'
      : tier === 4 // classified
        ? '/scenes/rarity-classified.jpg'
        : tier === 3 // restricted
          ? '/scenes/rarity-restricted.jpg'
          : tier === 2 // milspec
            ? '/scenes/rarity-milspec.jpg'
            : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto px-4 py-6"
      style={{
        background: jackpot
          ? `radial-gradient(circle at 50% 40%, rgba(${bestRgb}, 0.35), rgba(5,7,12,0.92) 60%)`
          : bigWin
            ? `radial-gradient(circle at 50% 40%, rgba(${bestRgb}, 0.20), rgba(5,7,12,0.88) 70%)`
            : 'rgba(5,7,12,0.82)',
        backdropFilter: 'blur(14px)',
        animation: jackpot ? 'drop-shake 480ms cubic-bezier(0.36, 0.07, 0.19, 0.97)' : undefined,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      {/* Rarity-tier AI backdrop. Sits behind all overlays; only renders for
          mil-spec and above so common drops still get the clean radial scrim. */}
      {rarityBackdrop !== null && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={rarityBackdrop}
          alt=""
          aria-hidden
          className="pointer-events-none absolute inset-0 size-full object-cover"
          style={{
            opacity: jackpot ? 0.55 : tier >= 5 ? 0.45 : 0.32,
            animation: jackpot
              ? 'drop-bg-zoom 7s ease-out infinite alternate'
              : 'drop-bg-zoom 12s ease-out infinite alternate',
          }}
          loading="lazy"
        />
      )}
      {tier >= 3 && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 50%, rgba(${bestRgb}, 0.18), transparent 65%)`,
            animation: 'drop-aura 2.2s ease-in-out infinite',
          }}
          aria-hidden
        />
      )}
      {bigWin && <Confetti rgb={bestRgb} dense={jackpot} />}

      <button
        type="button"
        onClick={handleClose}
        className="absolute right-6 top-6 z-10 grid size-9 place-items-center rounded-[10px] transition-colors hover:bg-white/10"
        style={{ color: 'rgba(255,255,255,0.70)' }}
        aria-label="Kapat — kalanlar envantere eklenir"
      >
        <X className="size-4" aria-hidden />
      </button>

      <div
        className="relative z-10 flex w-full max-w-[920px] flex-col gap-5"
        style={{ animation: 'drop-pop 520ms cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        {/* Header chips */}
        <div className="flex flex-wrap items-center justify-center gap-3 text-center">
          {jackpot && (
            <span
              className="rounded-[8px] px-3 py-1.5 text-[11px] font-extrabold uppercase"
              style={{
                background: bestColor,
                color: '#fff',
                letterSpacing: '0.20em',
                boxShadow: `0 4px 16px rgba(${bestRgb}, 0.50)`,
              }}
            >
              ★ Jackpot ★
            </span>
          )}
          {bigWin && !jackpot && (
            <span
              className="rounded-[8px] px-3 py-1.5 text-[11px] font-extrabold uppercase"
              style={{
                background: bestColor,
                color: '#fff',
                letterSpacing: '0.18em',
                boxShadow: `0 4px 14px rgba(${bestRgb}, 0.40)`,
              }}
            >
              {RARITY_LABEL[bestDrop.skin.rarity]} drop
            </span>
          )}
          {isDemo && (
            <span
              className="rounded-[6px] border px-2 py-1 text-[10px] font-bold uppercase"
              style={{
                background: 'rgba(245,179,0,0.10)',
                borderColor: '#f5b300',
                color: '#f5b300',
                letterSpacing: '0.14em',
              }}
            >
              Demo · gerçek kazanç yok
            </span>
          )}
        </div>

        {/* Total only — net (kar/zarar) intentionally hidden to avoid loss-framing */}
        {!isDemo && (
          <div className="flex flex-col items-center gap-1">
            <span
              className="text-[10px] font-bold uppercase"
              style={{ letterSpacing: '0.14em', color: 'rgba(255,255,255,0.65)' }}
            >
              Toplam Kazanım
            </span>
            <span
              className="tabular-nums leading-none"
              style={{
                fontFamily: 'var(--font-display), sans-serif',
                fontWeight: 700,
                fontSize: bigWin ? 72 : 56,
                letterSpacing: '0.01em',
                color: '#fff',
                textShadow: bigWin
                  ? `0 0 32px rgba(${bestRgb}, 0.70), 0 4px 18px rgba(0,0,0,0.55)`
                  : '0 4px 18px rgba(0,0,0,0.55)',
              }}
            >
              {formatUsd(total)}
            </span>
          </div>
        )}

        {/* Drops row */}
        <div className="flex flex-wrap items-stretch justify-center gap-3">
          {drops.map((d) => (
            <DropCard
              key={d.dropId}
              drop={d}
              big={drops.length === 1}
              isBest={drops.length > 1 && d.dropId === bestDrop.dropId}
              settled={settled[d.dropId]}
              onSell={() => sellOneOptimistic(d)}
              onKeep={() => keepOneOptimistic(d)}
            />
          ))}
        </div>

        {/* Actions */}
        {!isDemo && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {/* Bulk buttons only when there are multiple drops — for a single drop
                the per-card Sat/Sakla buttons are sufficient. */}
            {!isSingle && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSettled((s) => {
                      const next = { ...s };
                      for (const d of drops) {
                        if (d.status === 'pending' && next[d.dropId] === undefined) next[d.dropId] = 'sold';
                      }
                      return next;
                    });
                    onSellAll();
                  }}
                  className="flex h-12 items-center gap-1.5 rounded-[12px] px-6 text-[14px] font-extrabold uppercase tracking-wider transition-transform active:translate-y-px"
                  style={{
                    background: 'linear-gradient(135deg, #22a06b 0%, #16a34a 50%, #15803d 100%)',
                    color: '#fff',
                    letterSpacing: '0.06em',
                    boxShadow: '0 6px 18px rgba(22,163,74,0.40)',
                  }}
                >
                  Hepsini sat · {formatUsd(total)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettled((s) => {
                      const next = { ...s };
                      for (const d of drops) {
                        if (d.status === 'pending' && next[d.dropId] === undefined) next[d.dropId] = 'kept';
                      }
                      return next;
                    });
                    onKeepAll();
                  }}
                  className="flex h-12 items-center rounded-[12px] border px-5 text-[13px] font-bold uppercase tracking-wider transition-colors"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    borderColor: 'rgba(255,255,255,0.18)',
                    color: '#fff',
                    letterSpacing: '0.06em',
                  }}
                >
                  Hepsini sakla
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onOpenAgain}
              className="flex h-12 items-center gap-1.5 rounded-[12px] border px-5 text-[13px] font-bold uppercase tracking-wider transition-colors"
              style={{
                background: 'rgba(255,255,255,0.06)',
                borderColor: 'rgba(255,255,255,0.18)',
                color: '#fff',
                letterSpacing: '0.06em',
              }}
            >
              Tekrar aç
            </button>
          </div>
        )}

        {isDemo && (
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onDismiss}
              className="flex h-12 items-center rounded-[12px] border px-5 text-[13px] font-bold uppercase tracking-wider"
              style={{
                background: 'rgba(255,255,255,0.06)',
                borderColor: 'rgba(255,255,255,0.18)',
                color: '#fff',
                letterSpacing: '0.06em',
              }}
            >
              Kapat
            </button>
            <button
              type="button"
              onClick={onOpenAgain}
              className="flex h-12 items-center gap-1.5 rounded-[12px] px-6 text-[14px] font-extrabold uppercase tracking-wider"
              style={{
                background: 'linear-gradient(135deg, #22a06b 0%, #16a34a 50%, #15803d 100%)',
                color: '#fff',
                letterSpacing: '0.06em',
                boxShadow: '0 6px 18px rgba(22,163,74,0.40)',
              }}
            >
              Tekrar aç (demo)
            </button>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes drop-aura {
          0%, 100% { opacity: 0.6; transform: scale(0.96); }
          50% { opacity: 1; transform: scale(1.04); }
        }
        @keyframes drop-pop {
          from { transform: scale(0.85) translateY(20px); opacity: 0; }
          70% { transform: scale(1.02) translateY(0); opacity: 1; }
          to { transform: scale(1) translateY(0); opacity: 1; }
        }
        @keyframes drop-shake {
          0%, 100% { transform: translate3d(0, 0, 0); }
          10% { transform: translate3d(-4px, 2px, 0); }
          20% { transform: translate3d(5px, -3px, 0); }
          30% { transform: translate3d(-6px, 2px, 0); }
          40% { transform: translate3d(4px, -2px, 0); }
          50% { transform: translate3d(-3px, 3px, 0); }
          60% { transform: translate3d(5px, -1px, 0); }
          70% { transform: translate3d(-2px, 2px, 0); }
          80% { transform: translate3d(3px, -2px, 0); }
          90% { transform: translate3d(-1px, 1px, 0); }
        }
        /* Cinematic Ken-Burns drift on the rarity backdrop image. Subtle so
           it amplifies suspense without making the reveal feel busy. */
        @keyframes drop-bg-zoom {
          0%   { transform: scale(1.00); }
          100% { transform: scale(1.10); }
        }
      `}</style>
    </div>
  );
}

function DropCard({
  drop, big, isBest, settled, onSell, onKeep,
}: {
  drop: DropDTO;
  big: boolean;
  isBest: boolean;
  settled: 'sold' | 'kept' | undefined;
  onSell: () => void;
  onKeep: () => void;
}) {
  const color = RARITY_COLOR[drop.skin.rarity];
  const rgb = RARITY_GLOW_RGB[drop.skin.rarity];
  const value = BigInt(drop.valueCC);
  const bigWin = isBigWin(drop.skin.rarity);
  const isSettled = settled !== undefined;

  const imageSize = big ? 200 : 90;
  const cardWidth = big ? 360 : 200;

  return (
    <div
      className="relative flex flex-col items-center gap-2 rounded-[16px] border p-4 transition-all"
      style={{
        width: cardWidth,
        background: `linear-gradient(180deg, rgba(${rgb}, 0.18) 0%, rgba(20, 25, 35, 0.85) 75%)`,
        borderColor: isBest || big ? color : 'rgba(255,255,255,0.12)',
        boxShadow: bigWin && !isSettled
          ? `0 12px 36px rgba(${rgb}, 0.45), 0 0 0 1.5px ${color}`
          : `0 6px 20px rgba(0,0,0,0.40)`,
        animation: bigWin && !isSettled ? `drop-card-glow 2.2s ease-in-out infinite` : undefined,
        opacity: isSettled ? 0.55 : 1,
        transform: isSettled ? 'scale(0.96)' : 'scale(1)',
      }}
    >
      <div
        className="absolute inset-x-4 top-0 h-[3px] rounded-full"
        style={{ background: color, boxShadow: `0 0 12px ${color}` }}
        aria-hidden
      />

      {isBest && !isSettled && (
        <span
          className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-[5px] px-2 py-0.5 text-[9px] font-extrabold uppercase"
          style={{
            background: color,
            color: '#fff',
            letterSpacing: '0.12em',
            boxShadow: `0 2px 8px rgba(${rgb}, 0.50)`,
          }}
        >
          En iyi
        </span>
      )}

      {/* Settled badge */}
      {isSettled && (
        <span
          className="absolute -top-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-[5px] px-2 py-0.5 text-[9px] font-extrabold uppercase"
          style={{
            background: settled === 'sold' ? '#22a06b' : 'rgba(255,255,255,0.18)',
            color: '#fff',
            letterSpacing: '0.12em',
          }}
        >
          <Check className="size-3" aria-hidden />
          {settled === 'sold' ? 'Satıldı' : 'Saklandı'}
        </span>
      )}

      <div
        className="grid place-items-center"
        style={{
          width: '100%',
          height: imageSize,
          background: `radial-gradient(ellipse at center, rgba(${rgb}, 0.30), transparent 70%)`,
        }}
      >
        {drop.skin.imageUrl !== null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={drop.skin.imageUrl}
            alt=""
            className="max-w-[88%] object-contain"
            style={{
              maxHeight: imageSize * 0.95,
              filter: bigWin && !isSettled ? `drop-shadow(0 8px 20px rgba(${rgb}, 0.55))` : `drop-shadow(0 4px 10px rgba(0,0,0,0.35))`,
            }}
            loading="eager"
          />
        ) : null}
      </div>

      <span
        className="text-[10px] font-bold uppercase"
        style={{ letterSpacing: '0.10em', color }}
      >
        {RARITY_LABEL[drop.skin.rarity]}
      </span>
      <div className="text-center">
        <div
          className={big ? 'text-[18px] font-extrabold leading-tight' : 'line-clamp-2 text-[12px] font-bold leading-tight'}
          style={{ color: '#fff' }}
        >
          {drop.skin.name}
        </div>
      </div>
      {/* Hide $ value in demo mode */}
      {!drop.isDemo && (
        <span
          className={big ? 'text-[26px] font-extrabold tabular-nums' : 'text-[16px] font-extrabold tabular-nums'}
          style={{
            color,
            textShadow: bigWin && !isSettled ? `0 0 16px rgba(${rgb}, 0.50)` : 'none',
          }}
        >
          {formatUsd(value)}
        </span>
      )}

      {drop.status === 'pending' && !isSettled && (
        <div className={big ? 'mt-2 grid w-full grid-cols-2 gap-2' : 'mt-1 grid w-full grid-cols-2 gap-1'}>
          <button
            type="button"
            onClick={onSell}
            className={`rounded-[8px] text-[11px] font-extrabold uppercase tracking-wider transition-transform active:translate-y-px ${big ? 'h-10' : 'h-8'}`}
            style={{
              background: 'linear-gradient(135deg, #22a06b, #16a34a)',
              color: '#fff',
              letterSpacing: '0.06em',
            }}
          >
            Sat
          </button>
          <button
            type="button"
            onClick={onKeep}
            className={`rounded-[8px] border text-[11px] font-bold uppercase tracking-wider transition-colors ${big ? 'h-10' : 'h-8'}`}
            style={{
              background: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.20)',
              color: '#fff',
              letterSpacing: '0.06em',
            }}
          >
            Sakla
          </button>
        </div>
      )}

      <Link
        href={`/verify/${drop.dropId}`}
        target="_blank"
        className="mt-auto flex items-center justify-center gap-1 text-[10px] font-semibold transition-colors hover:!text-[color:var(--color-accent)]"
        style={{ color: 'rgba(255,255,255,0.55)' }}
      >
        <ShieldCheck className="size-3" aria-hidden />
        Doğrula
      </Link>

      <style jsx>{`
        @keyframes drop-card-glow {
          0%, 100% {
            box-shadow: 0 12px 36px rgba(${rgb}, 0.35), 0 0 0 1.5px ${color};
          }
          50% {
            box-shadow: 0 16px 48px rgba(${rgb}, 0.60), 0 0 0 2px ${color};
          }
        }
      `}</style>
    </div>
  );
}

function Confetti({ rgb, dense }: { rgb: string; dense: boolean }) {
  const count = dense ? 80 : 40;
  const pieces = Array.from({ length: count }, (_, i) => i);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pieces.map((i) => {
        const left = (i * 17 + (i % 7) * 3) % 100;
        const delay = (i % 14) * 0.12;
        const dur = 2.6 + (i % 5) * 0.5;
        const size = 4 + (i % 4) * 2;
        const rot = (i * 27) % 360;
        return (
          <span
            key={i}
            className="absolute top-[-40px]"
            style={{
              left: `${left}%`,
              width: size,
              height: size * 0.45,
              background: `rgba(${rgb}, ${0.65 + ((i % 3) * 0.12)})`,
              borderRadius: 1,
              transform: `rotate(${rot}deg)`,
              animation: `drop-confetti-fall ${dur}s linear ${delay}s infinite`,
            }}
          />
        );
      })}
      <style jsx>{`
        @keyframes drop-confetti-fall {
          0% { transform: translateY(-40px) rotate(0deg); opacity: 0; }
          5% { opacity: 1; }
          100% { transform: translateY(110vh) rotate(720deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
