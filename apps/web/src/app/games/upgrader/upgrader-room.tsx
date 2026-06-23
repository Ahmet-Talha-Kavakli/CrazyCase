'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, PackageOpen } from 'lucide-react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { useWallet, type InventoryItem } from '@/lib/store';
import { useUpgraderStats } from '@/lib/upgrader-stats';
import { useSkinPool } from '@/lib/use-skin-pool';
import type { UpgraderPoolItem } from '@/lib/upgrader-pool.generated';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { useGlobalSidebar } from '@/lib/global-sidebar-store';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { StepHeader } from './step-header';
import { SkinBand } from './skin-band';
import { CircularGauge, type CircularGaugeHandle } from './circular-gauge';
import { MultiplierChips } from './multiplier-chips';
import { SkinPool } from './skin-pool';
import { getOrCreateUpgraderIdentity, type UpgraderIdentity } from './upgrader-identity';
import { playChime, playWin, playLoss, playAnticipation, setMuted, unlockAudio } from './upgrader-audio';
import './upgrader.css';

const HOUSE_EDGE = 0.95;
const MAX_PROBABILITY = 0.95;
const BIG_WIN_MULT = 5;

type Phase = 'idle' | 'spinning' | 'settled-win' | 'settled-bust';

function predictedProbability(sourceCC: bigint, targetCC: bigint): number {
  if (sourceCC <= 0n || targetCC <= sourceCC) return 0;
  const fair = Number(sourceCC) / Number(targetCC);
  return Math.min(fair * HOUSE_EDGE, MAX_PROBABILITY);
}

/**
 * Given a source value and a desired *multiplier*, return the cheapest pool
 * skin that fits within ±15% of `source × multiplier`. Fallback: cheapest
 * skin whose price ≥ source × multiplier.
 */
function pickSkinForMultiplier(
  pool: UpgraderPoolItem[],
  sourceCC: bigint,
  multiplier: number,
): string | null {
  if (sourceCC <= 0n || pool.length === 0) return null;
  const targetCC = Number(sourceCC) * multiplier;
  const candidates = pool.filter((it) => {
    const p = it.priceCC;
    return p >= targetCC * 0.85 && p <= targetCC * 1.15;
  });
  if (candidates.length > 0) {
    candidates.sort((a, b) => Math.abs(a.priceCC - targetCC) - Math.abs(b.priceCC - targetCC));
    return candidates[0]!.id;
  }
  const fallback = pool.filter((it) => it.priceCC >= targetCC).sort((a, b) => a.priceCC - b.priceCC);
  return fallback[0]?.id ?? null;
}

export function UpgraderRoom() {
  const { isSignedIn, isLoaded: clerkLoaded } = useUser();
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);

  const inventoryById = useMemo<Map<string, InventoryItem>>(
    () => new Map(inventory.map((it) => [it.instanceId, it])),
    [inventory],
  );

  const recordStat = useUpgraderStats((s) => s.recordRound);
  const openGlobalSidebar = useGlobalSidebar((s) => s.open);
  const { items: skinPool, byId: skinPoolById, loading: poolLoading } = useSkinPool();

  const [identity, setIdentity] = useState<UpgraderIdentity | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  /** Selected inventory instance id (cap=1). */
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [activeMult, setActiveMult] = useState<number | null>(null);
  const [muted, setMutedState] = useState<boolean>(false);
  const [popped, setPopped] = useState<boolean>(false);
  const [shattered, setShattered] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [revealResult, setRevealResult] = useState<null | {
    won: boolean;
    payoutCC: bigint;
    multiplier: number;
    netCC: bigint;
  }>(null);

  const fxRef = useRef<CrashFXHandle | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const gaugeRef = useRef<CircularGaugeHandle | null>(null);

  useEffect(() => {
    setIdentity(getOrCreateUpgraderIdentity());
    initialiseIfNeeded?.();
    // Sidebar auto-open — picking a source skin from inventory is the only
    // way to enter the game, so the panel should be visible on entry.
    openGlobalSidebar();
  }, [initialiseIfNeeded, openGlobalSidebar]);
  useEffect(() => { setMuted(muted); }, [muted]);
  useEffect(() => {
    if (identity === null) return;
    void fetch('/api/games/upgrader/session/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientPlayerId: identity.playerId,
        clientUsername: identity.username,
      }),
    }).catch(() => { /* ignore */ });
  }, [identity]);

  // Hard cap on selection to 1 — single-source upgrade.
  const cappedSelectedIds = useMemo(() => selectedIds.slice(0, 1), [selectedIds]);
  const sourceInventoryId = cappedSelectedIds[0] ?? null;
  const source = useMemo<InventoryItem | null>(
    () => (sourceInventoryId === null ? null : inventoryById.get(sourceInventoryId) ?? null),
    [sourceInventoryId, inventoryById],
  );
  const sourceCC = useMemo<bigint>(
    () => (source === null ? 0n : source.skin.priceCC),
    [source],
  );

  const target = useMemo(
    () => (targetId === null ? null : skinPoolById.get(targetId) ?? null),
    [targetId, skinPoolById],
  );
  const targetCC = useMemo(() => (target === null ? 0n : BigInt(target.priceCC)), [target]);
  const probability = useMemo(
    () => predictedProbability(sourceCC, targetCC),
    [sourceCC, targetCC],
  );
  const multiplier = useMemo(() => {
    if (sourceCC <= 0n || target === null) return 0;
    return Number(targetCC) / Number(sourceCC);
  }, [sourceCC, targetCC, target]);

  const handleSelectMult = useCallback((m: number | null) => {
    setActiveMult(m);
    if (m === null) return;
    const id = pickSkinForMultiplier(skinPool, sourceCC, m);
    if (id !== null) setTargetId(id);
  }, [sourceCC, skinPool]);

  const handleSelectTarget = useCallback((id: string) => {
    setTargetId(id);
    setActiveMult(null);
  }, []);

  const handleSelectionChange = useCallback((ids: string[]) => {
    if (phase !== 'idle') return;
    setSelectedIds(ids.slice(0, 1));
  }, [phase]);

  const canSpin =
    phase === 'idle'
    && isSignedIn === true
    && source !== null
    && target !== null
    && probability > 0;

  const handleSpin = useCallback(async () => {
    if (identity === null || !canSpin || source === null || target === null) return;
    unlockAudio();

    setPhase('spinning');
    setRevealResult(null);
    setPopped(false);
    setShattered(false);
    setErrorMsg(null);

    playAnticipation(380);
    await new Promise((r) => setTimeout(r, 380));

    try {
      const res = await fetch('/api/games/upgrader/round/spin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sourceInventoryId: source.instanceId,
          targetSkinId: target.id,
          clientPlayerId: identity.playerId,
          clientUsername: identity.username,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? 'Upgrade başarısız');
      }
      const json = (await res.json()) as {
        ok: boolean;
        spin: {
          roundId: string;
          won: boolean;
          rollValue: number;
          probability: number;
          multiplier: number;
          betCC: string;
          payoutCC: string;
          targetSkinId: string;
          targetHashName: string;
          targetImage: string;
          targetRarity: string;
        };
      };
      const r = json.spin;
      const payoutCC = BigInt(r.payoutCC);
      const stakeCC = BigInt(r.betCC);
      const netCC = payoutCC - stakeCC;

      await gaugeRef.current?.spinTo(r.rollValue, 4500);

      setPhase(r.won ? 'settled-win' : 'settled-bust');
      setRevealResult({ won: r.won, payoutCC, multiplier: r.multiplier, netCC });

      // Update local inventory: source consumed; on win append target.
      const nextInventory: InventoryItem[] = inventory.filter((it) => it.instanceId !== source.instanceId);
      if (r.won) {
        nextInventory.unshift({
          instanceId: `${r.roundId}-${target.id}`,
          skin: {
            id: target.id,
            weapon: target.displayName.split(' | ')[0] ?? '',
            name: target.displayName.split(' | ')[1]?.split(' (')[0] ?? target.displayName,
            rarity: poolRarityToInventory(target.rarity),
            exterior: 'FT',
            priceCC: BigInt(target.priceCC),
            imageUrl: target.image,
          },
          acquiredAt: Date.now(),
          source: 'upgrader',
        });
      }
      setInventory(nextInventory);

      if (r.won) {
        setPopped(true);
        gaugeRef.current?.pulseWin();
        playWin(r.multiplier >= BIG_WIN_MULT);
        const board = boardRef.current;
        if (board) {
          const rect = board.getBoundingClientRect();
          fxRef.current?.flashWin();
          fxRef.current?.fireConfetti({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 3,
            intensity: r.multiplier >= BIG_WIN_MULT ? 1.8 : 0.9,
          });
          if (r.multiplier >= BIG_WIN_MULT) fxRef.current?.shakeScreen('soft');
        }
      } else {
        setShattered(true);
        gaugeRef.current?.pulseLoss();
        playLoss();
        fxRef.current?.flashCrash();
      }

      recordStat({
        roundId: r.roundId,
        betCC: r.betCC,
        payoutCC: r.payoutCC,
        multiplier: r.multiplier,
        probability: r.probability,
        rollValue: r.rollValue,
        won: r.won,
        targetSkinId: r.targetSkinId,
        targetHashName: r.targetHashName,
        targetImage: r.targetImage,
        targetRarity: r.targetRarity,
        endedAt: Date.now(),
      });

      window.setTimeout(() => {
        setPhase('idle');
        setPopped(false);
        setShattered(false);
        setRevealResult(null);
        setSelectedIds([]);
        setTargetId(null);
        setActiveMult(null);
        gaugeRef.current?.reset();
      }, 3200);
    } catch (err) {
      setPhase('idle');
      setPopped(false);
      setShattered(false);
      gaugeRef.current?.reset();
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[upgrader] spin failed', err);
      setErrorMsg(message);
      window.setTimeout(() => setErrorMsg(null), 6000);
    }
  }, [identity, canSpin, source, target, recordStat, inventory, setInventory]);

  const ctaLabel = (() => {
    if (clerkLoaded && isSignedIn !== true) return 'Giriş yap';
    if (phase === 'spinning') return 'Dönüyor…';
    if (source === null) return 'Kaynak seç';
    if (target === null) return 'Hedef seç';
    if (probability <= 0) return 'Geçersiz hedef';
    return 'UPGRADE';
  })();

  const showLoginGate = clerkLoaded && isSignedIn !== true;
  const showEmptyInventoryGate = clerkLoaded && isSignedIn === true && inventory.length === 0;

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: cappedSelectedIds,
        onSelectionChange: handleSelectionChange,
        disabled: phase !== 'idle',
      }}
    >
      <div className="upgrader-page">
        <CrashFX containerRef={boardRef} handleRef={fxRef} />

        <div className="upgrader-page__bg" aria-hidden />

        <div className="upgrader-page__inner">
          <StepHeader />

          <section className="upgrader-board" ref={boardRef}>
            <SkinBand
              side="source"
              source={source}
              winChance={probability}
              popped={popped}
              shattered={shattered}
            />

            <div className="upgrader-gaugeCol">
              <CircularGauge
                ref={gaugeRef}
                winProbability={probability}
                size={320}
                disabled={target === null}
                onTick={(cycle) => playChime(cycle)}
              />
              <div className="upgrader-gaugeCol__center" aria-live="polite">
                <div className="upgrader-gaugeCol__pct">
                  {probability > 0 ? `${(probability * 100).toFixed(2)}%` : '—'}
                </div>
                <div className="upgrader-gaugeCol__sub">Upgrade chance</div>
              </div>
              <div className="upgrader-gaugeCol__balance">
                {source !== null ? `$${(Number(sourceCC) / 100).toFixed(2)}` : '—'}
                <small>Kaynak</small>
              </div>

              {revealResult !== null && phase !== 'spinning' && (
                <div className="upgrader-gaugeCol__banner" data-won={revealResult.won}>
                  {revealResult.won
                    ? `KAZANDIN +${formatNetUsd(revealResult.netCC)}`
                    : `TUTMADI · ${revealResult.multiplier.toFixed(2)}x`
                  }
                </div>
              )}

              {errorMsg !== null && (
                <div className="upgrader-gaugeCol__banner" data-won="false">
                  HATA · {errorMsg}
                </div>
              )}
            </div>

            <SkinBand
              side="target"
              item={target}
              multiplier={multiplier}
              popped={popped}
              shattered={shattered}
            />
          </section>

          <section className="upgrader-controls">
            <div className="upgrader-controls__left">
              <MultiplierChips
                selected={activeMult}
                onSelect={handleSelectMult}
                disabled={phase === 'spinning' || source === null}
              />
              <button
                type="button"
                onClick={() => openGlobalSidebar()}
                disabled={phase !== 'idle'}
                className="upgrader-sourcePicker"
              >
                <PackageOpen size={14} aria-hidden />
                {source === null ? 'Envanterden kaynak seç' : 'Kaynağı değiştir'}
              </button>
            </div>
            {showLoginGate ? (
              <Link href="/sign-in?redirect_url=/games/upgrader" className="upgrader-cta">
                <span className="upgrader-cta__title">GİRİŞ YAP</span>
                <small className="upgrader-cta__sub">Skin envanterin için</small>
              </Link>
            ) : (
              <button
                type="button"
                disabled={!canSpin}
                onClick={handleSpin}
                data-phase={phase}
                className="upgrader-cta"
              >
                <span className="upgrader-cta__title">{ctaLabel}</span>
                {canSpin && (
                  <small className="upgrader-cta__sub">
                    ${(Number(sourceCC) / 100).toFixed(2)} · {(probability * 100).toFixed(1)}%
                  </small>
                )}
              </button>
            )}
          </section>

          {showEmptyInventoryGate && (
            <div className="upgrader-emptyHint">
              <PackageOpen size={32} aria-hidden />
              <h3>Envanterin boş</h3>
              <p>
                Upgrade için bir kaynak skinin olmalı. Case açarak veya başka oyunlardan
                skin kazanarak başla.
              </p>
              <Link href="/games/case-opening" className="upgrader-emptyHint__cta">
                Case aç
              </Link>
            </div>
          )}

          <SkinPool
            pool={skinPool}
            loading={poolLoading}
            selectedTargetId={targetId}
            onSelectTarget={handleSelectTarget}
            sourceCC={sourceCC}
            maxProbability={MAX_PROBABILITY}
            houseEdge={HOUSE_EDGE}
          />
        </div>

        <button
          type="button"
          onClick={() => setMutedState((m) => !m)}
          className="upgrader-mute"
          aria-label="Sesi aç/kapat"
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>
    </InventorySelectionProvider>
  );
}

function formatNetUsd(cents: bigint): string {
  const abs = cents < 0n ? -cents : cents;
  const whole = abs / 100n;
  const rem = abs % 100n;
  return `$${whole.toString()}.${rem.toString().padStart(2, '0')}`;
}

function poolRarityToInventory(r: string): InventoryItem['skin']['rarity'] {
  switch (r) {
    case 'milspec': return 'milspec';
    case 'restricted': return 'restricted';
    case 'classified': return 'classified';
    case 'covert':
    case 'knife':
    case 'glove':
      return 'covert';
    default: return 'restricted';
  }
}
