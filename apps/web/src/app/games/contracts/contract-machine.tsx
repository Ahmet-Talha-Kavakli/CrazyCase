'use client';

import { useEffect, useMemo, useState } from 'react';
import { Cpu, FlaskConical, Sparkles } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { RarityBadge } from '@/components/skin';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';
import type { InventoryItem } from '@/lib/store';
import type { SerialisedSkin } from './contracts-room';

export type MachinePhase = 'idle' | 'sealing' | 'computing' | 'revealing' | 'revealed';

interface Props {
  phase: MachinePhase;
  /** The 10 selected source items, in display order. */
  sources: InventoryItem[];
  /** Won skin (only set in 'revealing' and 'revealed' phases). */
  wonSkin: SerialisedSkin | null;
  inputTotalCC: bigint;
  onAdvance: () => void;
  onKeep: () => void;
  onSell: () => void;
}

export function ContractMachine({
  phase,
  sources,
  wonSkin,
  inputTotalCC,
  onAdvance,
  onKeep,
  onSell,
}: Props) {
  const machinePhase = phase;
  const wonColor = wonSkin !== null ? rarityColor(wonSkin.rarity) : '#5e98d9';
  const wonPrice = wonSkin !== null ? BigInt(wonSkin.priceCC) : 0n;
  const delta = wonSkin !== null ? wonPrice - inputTotalCC : 0n;
  const profitable = delta >= 0n;

  return (
    <Card
      variant="glass"
      padding="lg"
      radius="xl"
      className="relative overflow-hidden"
      style={
        {
          '--rarity-color': wonColor,
        } as React.CSSProperties
      }
    >
      <style>{`
        @keyframes contracts-rotate {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes contracts-rotate-reverse {
          from { transform: rotate(360deg); }
          to   { transform: rotate(0deg); }
        }
        @keyframes contracts-pulse {
          0%, 100% { opacity: 0.6; transform: scale(1); }
          50%      { opacity: 1;   transform: scale(1.08); }
        }
        @keyframes contracts-fly-in {
          0%   { transform: translate(var(--from-x), var(--from-y)) scale(1) rotate(0); opacity: 1; }
          60%  { transform: translate(calc(var(--from-x) * 0.2), calc(var(--from-y) * 0.2)) scale(0.55) rotate(180deg); opacity: 1; }
          100% { transform: translate(0, 0) scale(0.05) rotate(360deg); opacity: 0; }
        }
        @keyframes contracts-particle {
          0%   { opacity: 0; transform: translate(0, 0) scale(0.4); }
          30%  { opacity: 1; }
          100% { opacity: 0; transform: translate(var(--tx), var(--ty)) scale(0); }
        }
        @keyframes contracts-reveal-glow {
          from { box-shadow: 0 0 0 var(--rarity-color); }
          to   { box-shadow: 0 0 120px var(--rarity-color); }
        }
        @keyframes contracts-reveal-rise {
          from { transform: translateY(40px) scale(0.7); opacity: 0; }
          to   { transform: translateY(0) scale(1); opacity: 1; }
        }
      `}</style>

      <div className="grid items-stretch gap-6 lg:grid-cols-[1fr_auto_1fr]">
        <SourceStack sources={sources} phase={machinePhase} />

        <Machine
          phase={machinePhase}
          wonColor={wonColor}
          wonSkin={wonSkin}
        />

        <ResultPanel
          phase={machinePhase}
          wonSkin={wonSkin}
          wonPrice={wonPrice}
          inputTotalCC={inputTotalCC}
          profitable={profitable}
          delta={delta}
          onAdvance={onAdvance}
          onKeep={onKeep}
          onSell={onSell}
        />
      </div>
    </Card>
  );
}

// ─── Source stack on the left ────────────────────────────────────────────────

function SourceStack({
  sources,
  phase,
}: {
  sources: InventoryItem[];
  phase: MachinePhase;
}) {
  // Pre-compute one fly-in delay + offset per source so the animation reads
  // as a scoop-in of all 10 skins arriving from different angles.
  const offsets = useMemo(() => {
    return sources.map((_, i) => {
      const angle = (i / Math.max(1, sources.length)) * Math.PI * 2;
      const radius = 90 + (i % 3) * 16;
      return {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius * 0.6,
        delay: i * 60,
      };
    });
  }, [sources]);

  const animating = phase === 'sealing' || phase === 'computing';

  return (
    <div className="space-y-2">
      <Text variant="footnote" className="font-semibold uppercase tracking-wider">
        Girdi · {sources.length}/10
      </Text>
      <ul className="grid grid-cols-5 gap-1.5">
        {sources.map((item, idx) => {
          const off = offsets[idx]!;
          const flying = phase === 'sealing';
          return (
            <li
              key={item.instanceId}
              className="aspect-square overflow-hidden rounded-[--radius-sm]"
              style={
                flying
                  ? ({
                      '--from-x': '0px',
                      '--from-y': '0px',
                      animation: `contracts-fly-in 900ms ease-in ${off.delay}ms forwards`,
                    } as React.CSSProperties)
                  : phase === 'idle' || phase === 'computing' || phase === 'revealing' || phase === 'revealed'
                    ? animating
                      ? { opacity: 0 }
                      : undefined
                    : undefined
              }
            >
              <SkinThumbnail skin={item.skin} size="xs" />
            </li>
          );
        })}
      </ul>
      {sources.length < 10 && (
        <Text variant="caption" className="text-center">
          {10 - sources.length} skin daha eklenmeli
        </Text>
      )}
    </div>
  );
}

// ─── Center machine ──────────────────────────────────────────────────────────

function Machine({
  phase,
  wonColor,
  wonSkin,
}: {
  phase: MachinePhase;
  wonColor: string;
  wonSkin: SerialisedSkin | null;
}) {
  const computing = phase === 'computing' || phase === 'sealing';
  const showReveal = phase === 'revealing' || phase === 'revealed';

  return (
    <div className="relative mx-auto flex h-[280px] w-[280px] flex-col items-center justify-center">
      {/* Outer concentric rings */}
      <div
        aria-hidden
        className="absolute inset-0 rounded-full border"
        style={{
          borderColor: `${wonColor}33`,
          animation: computing ? 'contracts-rotate 8s linear infinite' : undefined,
        }}
      />
      <div
        aria-hidden
        className="absolute inset-3 rounded-full border border-dashed"
        style={{
          borderColor: `${wonColor}55`,
          animation: computing
            ? 'contracts-rotate-reverse 6s linear infinite'
            : undefined,
        }}
      />
      <div
        aria-hidden
        className="absolute inset-7 rounded-full"
        style={{
          background: `radial-gradient(circle, ${wonColor}33, transparent 70%)`,
          animation: computing ? 'contracts-pulse 1.6s ease-in-out infinite' : undefined,
        }}
      />

      {/* Particle burst on compute */}
      {computing && <ParticleBurst color={wonColor} />}

      {/* Center label / reveal */}
      <div className="relative z-10 flex flex-col items-center justify-center">
        {phase === 'idle' && (
          <div className="text-center">
            <FlaskConical
              className="mx-auto h-10 w-10 text-[color:var(--color-label-tertiary)]"
              aria-hidden
            />
            <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
              Bekleniyor
            </div>
          </div>
        )}
        {phase === 'sealing' && (
          <div className="text-center">
            <Cpu className="mx-auto h-10 w-10" aria-hidden style={{ color: wonColor }} />
            <div
              className="mt-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: wonColor }}
            >
              Topluyor
            </div>
          </div>
        )}
        {phase === 'computing' && (
          <div className="text-center">
            <Cpu
              className="mx-auto h-10 w-10 animate-pulse"
              aria-hidden
              style={{ color: wonColor }}
            />
            <div
              className="mt-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: wonColor }}
            >
              Hesaplıyor…
            </div>
          </div>
        )}
        {showReveal && wonSkin !== null && (
          <div
            className="relative w-[220px] rounded-[--radius-md] border-2 bg-[color:var(--color-surface-secondary)] p-2"
            style={{
              borderColor: wonColor,
              animation:
                'contracts-reveal-rise 480ms cubic-bezier(0.2,0.9,0.3,1.15) both, contracts-reveal-glow 600ms ease-out forwards',
              boxShadow: `0 0 64px ${wonColor}55`,
            }}
          >
            <SkinThumbnail skin={wonSkin} size="sm" />
            <div className="mt-1 text-center">
              <RarityBadge rarity={wonSkin.rarity} size="xs" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ParticleBurst({ color }: { color: string }) {
  const particles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const radius = 90 + Math.random() * 30;
        return {
          tx: `${Math.cos(angle) * radius}px`,
          ty: `${Math.sin(angle) * radius}px`,
          delay: Math.random() * 800,
          duration: 1200 + Math.random() * 400,
        };
      }),
    [],
  );
  return (
    <>
      {particles.map((p, idx) => (
        <span
          key={idx}
          aria-hidden
          className="absolute left-1/2 top-1/2 h-1 w-1 rounded-full"
          style={
            {
              backgroundColor: color,
              boxShadow: `0 0 6px ${color}`,
              '--tx': p.tx,
              '--ty': p.ty,
              animation: `contracts-particle ${p.duration}ms ease-out ${p.delay}ms infinite`,
            } as React.CSSProperties
          }
        />
      ))}
    </>
  );
}

// ─── Result panel on the right ───────────────────────────────────────────────

function ResultPanel({
  phase,
  wonSkin,
  wonPrice,
  inputTotalCC,
  profitable,
  delta,
  onAdvance,
  onKeep,
  onSell,
}: {
  phase: MachinePhase;
  wonSkin: SerialisedSkin | null;
  wonPrice: bigint;
  inputTotalCC: bigint;
  profitable: boolean;
  delta: bigint;
  onAdvance: () => void;
  onKeep: () => void;
  onSell: () => void;
}) {
  if (phase === 'idle' || phase === 'sealing' || phase === 'computing') {
    return (
      <PendingPanel phase={phase} inputTotalCC={inputTotalCC} onAdvance={onAdvance} />
    );
  }
  if (wonSkin === null) {
    return <PendingPanel phase={phase} inputTotalCC={inputTotalCC} onAdvance={onAdvance} />;
  }
  const wonColor = rarityColor(wonSkin.rarity);

  return (
    <div className="flex flex-col justify-between">
      <div>
        <Text variant="footnote" className="font-semibold uppercase tracking-wider">
          Sonuç
        </Text>
        <div
          className="mt-1 text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: wonColor }}
        >
          {rarityLabel(wonSkin.rarity)} · Trade-up tamam
        </div>
        <Heading level="title-3" as="h3" className="mt-1">
          {wonSkin.name}
        </Heading>
        <Text variant="footnote">{wonSkin.weapon}</Text>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <MicroStat label="Çıktı" value={`${formatCC(wonPrice)} CC`} accent="var(--color-label-primary)" />
          <MicroStat
            label="Delta"
            value={`${delta >= 0n ? '+' : ''}${formatCC(delta)} CC`}
            accent={
              profitable
                ? 'var(--color-system-green)'
                : 'var(--color-system-red)'
            }
          />
        </div>
        <div className="mt-1 text-[10px] tabular-nums text-[color:var(--color-label-tertiary)]">
          ≈ {ccToUsd(wonPrice)} · Girdi: {formatCC(inputTotalCC)} CC
        </div>
      </div>

      <div
        className={cn(
          'mt-4 flex flex-col gap-2',
          phase === 'revealed' ? 'opacity-100' : 'opacity-60',
        )}
      >
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onClick={onKeep}
          disabled={phase !== 'revealed'}
          leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
        >
          Envantere ekle
        </Button>
        <Button
          variant="secondary"
          size="md"
          fullWidth
          onClick={onSell}
          disabled={phase !== 'revealed'}
        >
          Sat · {formatCC(wonPrice)} CC
        </Button>
      </div>
    </div>
  );
}

function PendingPanel({
  phase,
  inputTotalCC,
  onAdvance,
}: {
  phase: MachinePhase;
  inputTotalCC: bigint;
  onAdvance: () => void;
}) {
  const running = phase === 'sealing' || phase === 'computing';
  return (
    <div className="flex flex-col justify-between">
      <div>
        <Text variant="footnote" className="font-semibold uppercase tracking-wider">
          Girdi değeri
        </Text>
        <div className="mt-1 text-[24px] font-bold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(inputTotalCC)} CC
        </div>
        <div className="text-[11px] tabular-nums text-[color:var(--color-label-tertiary)]">
          ≈ {ccToUsd(inputTotalCC)}
        </div>
        <Text variant="footnote" className="mt-3">
          {phase === 'idle'
            ? 'Tam olarak 10 skin seçtikten sonra sözleşmeyi başlat. Sonuç PF ile doğrulanabilir.'
            : phase === 'sealing'
              ? 'Skinler birleşiyor…'
              : 'Sonuç hesaplanıyor…'}
        </Text>
      </div>

      <Button
        variant="primary"
        size="xl"
        fullWidth
        onClick={onAdvance}
        loading={running}
        disabled={running}
        className="mt-4"
        leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
      >
        {running ? 'Çalışıyor…' : 'Sözleşme oluştur'}
      </Button>
    </div>
  );
}

function MicroStat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: string;
}) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className="text-[13px] font-semibold tabular-nums"
        style={{ color: accent ?? 'var(--color-label-primary)' }}
      >
        {value}
      </div>
    </div>
  );
}
