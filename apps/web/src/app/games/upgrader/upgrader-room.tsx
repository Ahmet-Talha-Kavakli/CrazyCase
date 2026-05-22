'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Sparkles, ShieldCheck, ArrowRight, Lock } from 'lucide-react';
import { toast } from 'sonner';
import type { SkinItem, SkinRarity, SkinExterior } from '@crazycase/core';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading, Text } from '@/components/ui/typography';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { RarityBadge } from '@/components/skin/rarity-badge';
import { createInventoryItem, useWallet, type InventoryItem } from '@/lib/store';
import { useUpgraderStats, type UpgraderRoundStat } from '@/lib/upgrader-stats';
import {
  UPGRADER_HOUSE_EDGE,
  UPGRADER_MAX_PROBABILITY,
} from '@/lib/upgrader-session';
import { formatCC } from '@/lib/format';
import { SourcePicker } from './source-picker';
import { TargetPicker } from './target-picker';
import { UpgradeDial, type DialPhase } from './upgrade-dial';
import { ProbabilityDisplay } from './probability-display';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';

export interface SerialisedSkin {
  id: string;
  name: string;
  weapon: string;
  exterior: SkinExterior;
  rarity: SkinRarity;
  priceCC: string;
  imageUrl: string;
  statTrak?: boolean;
  souvenir?: boolean;
}

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface PlayResponse {
  roundId: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  rngRaw: string;
  rollValue: number;
  probability: number;
  multiplier: number;
  won: boolean;
  endedAt: number;
}

const SPIN_DURATION_MS = 3000;

function probabilityForUpgrade(sourceCC: bigint, targetCC: bigint): number {
  if (sourceCC <= 0n || targetCC <= 0n) return 0;
  if (targetCC <= sourceCC) return 0;
  const fair = Number(sourceCC) / Number(targetCC);
  return Math.min(fair * UPGRADER_HOUSE_EDGE, UPGRADER_MAX_PROBABILITY);
}

function deserialise(skin: SerialisedSkin): SkinItem {
  return {
    id: skin.id,
    name: skin.name,
    weapon: skin.weapon,
    exterior: skin.exterior,
    rarity: skin.rarity,
    priceCC: BigInt(skin.priceCC),
    imageUrl: skin.imageUrl,
    ...(skin.statTrak === true ? { statTrak: true } : {}),
    ...(skin.souvenir === true ? { souvenir: true } : {}),
  };
}

export function UpgraderRoom({ catalogue }: { catalogue: SerialisedSkin[] }) {
  const inventory = useWallet((s) => s.inventory);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const sellInventoryItem = useWallet((s) => s.sellInventoryItem);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordUpgraderStat = useUpgraderStats((s) => s.recordRound);
  const upgraderHistory = useUpgraderStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [sourceInstanceId, setSourceInstanceId] = useState<string | null>(null);
  const [targetSkinId, setTargetSkinId] = useState<string | null>(null);
  const [dialPhase, setDialPhase] = useState<DialPhase>('idle');
  const [pendingResult, setPendingResult] = useState<PlayResponse | null>(null);
  const [pendingSourceSnapshot, setPendingSourceSnapshot] =
    useState<InventoryItem | null>(null);
  const [pendingTargetSnapshot, setPendingTargetSnapshot] =
    useState<SerialisedSkin | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedRound, setSelectedRound] = useState<UpgraderRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/upgrader/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  // Deselect the source if it disappears from inventory (e.g. consumed last round).
  useEffect(() => {
    if (
      sourceInstanceId !== null &&
      !inventory.some((i) => i.instanceId === sourceInstanceId)
    ) {
      setSourceInstanceId(null);
    }
  }, [inventory, sourceInstanceId]);

  const selectedSource = useMemo(
    () => inventory.find((i) => i.instanceId === sourceInstanceId) ?? null,
    [inventory, sourceInstanceId],
  );
  const selectedTarget = useMemo(
    () => catalogue.find((s) => s.id === targetSkinId) ?? null,
    [catalogue, targetSkinId],
  );

  // Live probability for the dial — uses *pendingTargetSnapshot* during spin so
  // the numbers don't change underneath the player if they change selection.
  const dialSource =
    dialPhase === 'idle' ? selectedSource : pendingSourceSnapshot;
  const dialTarget =
    dialPhase === 'idle' ? selectedTarget : pendingTargetSnapshot;

  const dialSourceCC = dialSource?.skin.priceCC ?? null;
  const dialTargetCC =
    dialTarget !== null ? BigInt(dialTarget.priceCC) : null;

  const probability = useMemo(() => {
    if (pendingResult !== null) return pendingResult.probability;
    if (dialSourceCC === null || dialTargetCC === null) return 0;
    return probabilityForUpgrade(dialSourceCC, dialTargetCC);
  }, [pendingResult, dialSourceCC, dialTargetCC]);

  const multiplier = useMemo(() => {
    if (pendingResult !== null) return pendingResult.multiplier;
    if (dialSourceCC === null || dialTargetCC === null || dialSourceCC <= 0n) return 0;
    return Number(dialTargetCC) / Number(dialSourceCC);
  }, [pendingResult, dialSourceCC, dialTargetCC]);

  const canUpgrade =
    session !== null &&
    selectedSource !== null &&
    selectedTarget !== null &&
    BigInt(selectedTarget.priceCC) > selectedSource.skin.priceCC &&
    dialPhase === 'idle' &&
    !busy;

  // ─── Action: trigger upgrade ─────────────────────────────────────────────

  const onUpgrade = useCallback(async () => {
    if (!canUpgrade || session === null || selectedSource === null || selectedTarget === null) {
      return;
    }
    setError(null);
    setBusy(true);

    // Snapshot the source/target so selection changes after click don't leak in.
    const sourceSnapshot = selectedSource;
    const targetSnapshot = selectedTarget;
    setPendingSourceSnapshot(sourceSnapshot);
    setPendingTargetSnapshot(targetSnapshot);

    try {
      const clientSeed = crypto.randomUUID();
      const response = await fetch('/api/games/upgrader/round/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          sourceSkinId: sourceSnapshot.skin.id,
          sourcePriceCC: sourceSnapshot.skin.priceCC.toString(),
          targetSkinId: targetSnapshot.id,
          targetPriceCC: targetSnapshot.priceCC,
          clientSeed,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Yükseltme reddedildi (${response.status})`);
      }
      const data = (await response.json()) as PlayResponse;
      setPendingResult(data);
      setDialPhase('spinning');
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yükseltme başarısız.');
      setPendingSourceSnapshot(null);
      setPendingTargetSnapshot(null);
    } finally {
      setBusy(false);
    }
  }, [canUpgrade, session, selectedSource, selectedTarget]);

  // ─── Settle after the dial finishes spinning ─────────────────────────────

  const settle = useCallback(() => {
    if (
      pendingResult === null ||
      pendingSourceSnapshot === null ||
      pendingTargetSnapshot === null ||
      session === null
    ) {
      return;
    }

    const result = pendingResult;
    const sourceItem = pendingSourceSnapshot;
    const targetSkin = pendingTargetSnapshot;
    const sourceCC = sourceItem.skin.priceCC;
    const targetCC = BigInt(targetSkin.priceCC);

    // Inventory swap via store primitives — we never touch store internals.
    // sellInventoryItem(instanceId) removes the item *and* credits its price.
    // We immediately debit the same amount → net zero, leaving the inventory
    // mutated correctly. On win we then add the target skin.
    const credited = sellInventoryItem(sourceItem.instanceId);
    if (credited !== null) {
      // Should always succeed since balance was just credited.
      debit(credited);
    }
    if (result.won) {
      const targetItem = deserialise(targetSkin);
      addInventoryItem(createInventoryItem(targetItem, 'trade'));
    }

    // Flash the right outcome on the dial.
    setDialPhase(result.won ? 'landed-win' : 'landed-loss');

    // Persist stats + history.
    const stat: UpgraderRoundStat = {
      roundId: result.roundId,
      sourceSkinId: sourceItem.skin.id,
      sourceSkinName: sourceItem.skin.name,
      sourceSkinRarity: sourceItem.skin.rarity,
      sourcePriceCC: sourceCC.toString(),
      targetSkinId: targetSkin.id,
      targetSkinName: targetSkin.name,
      targetSkinRarity: targetSkin.rarity,
      targetPriceCC: targetCC.toString(),
      multiplier: result.multiplier,
      probability: result.probability,
      rollValue: result.rollValue,
      won: result.won,
      serverSeedHash: result.serverSeedHash,
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      rngRaw: result.rngRaw,
      endedAt: result.endedAt,
    };
    recordUpgraderStat(stat);
    recordWalletHistory({
      roundId: `upgrader-${result.roundId}`,
      gameType: 'upgrader',
      caseName: 'Upgrader',
      wonSkinName: result.won
        ? `${sourceItem.skin.name} → ${targetSkin.name}`
        : `Fail · ${sourceItem.skin.name}`,
      wonSkinRarity: result.won ? targetSkin.rarity : 'consumer',
      wonSkinPriceCC: result.won ? targetCC.toString() : '0',
      costCC: sourceCC.toString(),
      serverSeedHash: result.serverSeedHash,
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      rngRaw: result.rngRaw,
      endedAt: result.endedAt,
    });

    if (result.won) {
      toast.success(`Upgrade başarılı! +${targetSkin.name}`, {
        description: `${result.multiplier.toFixed(2)}× · ${formatCC(targetCC - sourceCC)} CC kazanç`,
      });
    } else {
      toast.error('Upgrade başarısız', {
        description: `${(result.probability * 100).toFixed(1)}% şans · −${formatCC(sourceCC)} CC`,
      });
    }
  }, [
    pendingResult,
    pendingSourceSnapshot,
    pendingTargetSnapshot,
    session,
    sellInventoryItem,
    debit,
    addInventoryItem,
    recordUpgraderStat,
    recordWalletHistory,
  ]);

  const onDialSpinEnd = useCallback(() => {
    settle();
  }, [settle]);

  const onReset = useCallback(() => {
    setDialPhase('idle');
    setPendingResult(null);
    setPendingSourceSnapshot(null);
    setPendingTargetSnapshot(null);
    setTargetSkinId(null);
    setError(null);
  }, []);

  // Auto-clear the landed flash after a moment so the player can play again.
  useEffect(() => {
    if (dialPhase !== 'landed-win' && dialPhase !== 'landed-loss') return;
    const t = setTimeout(() => {
      onReset();
    }, 1800);
    return () => clearTimeout(t);
  }, [dialPhase, onReset]);

  // ─── Render ──────────────────────────────────────────────────────────────

  const dialRollValue =
    dialPhase === 'idle' ? null : pendingResult?.rollValue ?? null;

  const noSource = selectedSource === null;
  const noTarget = selectedTarget === null;
  const targetTooCheap =
    selectedSource !== null &&
    selectedTarget !== null &&
    BigInt(selectedTarget.priceCC) <= selectedSource.skin.priceCC;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Tüm oyunlar
        </Link>
        <div className="flex items-center gap-2">
          <Badge size="sm" tone="accent">
            Upgrader · Solo · Beta
          </Badge>
          {session !== null && (
            <details className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-1.5 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 text-[color:var(--color-label-secondary)]">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[color:var(--color-accent)]"
                  aria-hidden
                />
                Provably Fair
              </summary>
              <dl className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Hash:</dt>{' '}
                  <dd className="inline break-all">{session.serverSeedHash}</dd>
                </div>
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">
                    Nonce:
                  </dt>{' '}
                  <dd className="inline tabular-nums">{session.nonce}</dd>
                </div>
              </dl>
            </details>
          )}
        </div>
      </div>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip
          rounds={upgraderHistory.slice(0, 30)}
          onSelect={(r) => {
            setSelectedRound(r);
            setModalOpen(true);
          }}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)]">
        <SourcePicker
          inventory={inventory}
          selectedInstanceId={sourceInstanceId}
          onSelect={setSourceInstanceId}
          disabled={dialPhase !== 'idle' || busy}
        />

        <Card
          variant="glass"
          padding="md"
          radius="xl"
          className="flex flex-col items-center justify-between gap-3"
        >
          <div className="flex w-full items-center justify-center gap-3">
            <SkinPreview
              skin={selectedSource?.skin ?? null}
              label="Kaynak"
              fallback="Envanterden seç"
            />
            <ArrowRight
              className="h-5 w-5 shrink-0 text-[color:var(--color-label-tertiary)]"
              aria-hidden
            />
            <SkinPreview
              skin={selectedTarget !== null ? deserialise(selectedTarget) : null}
              label="Hedef"
              fallback="Kataloğdan seç"
            />
          </div>

          <ProbabilityDisplay
            probability={probability}
            multiplier={multiplier}
            sourcePriceCC={dialSourceCC}
            targetPriceCC={dialTargetCC}
          />

          <UpgradeDial
            probability={probability}
            phase={dialPhase}
            rollValue={dialRollValue}
            spinDurationMs={SPIN_DURATION_MS}
            onSpinEnd={onDialSpinEnd}
          />

          <div className="w-full">
            <Button
              variant="primary"
              size="xl"
              fullWidth
              loading={busy}
              disabled={!canUpgrade}
              onClick={onUpgrade}
              leftIcon={
                canUpgrade ? (
                  <Sparkles className="h-4 w-4" aria-hidden />
                ) : (
                  <Lock className="h-4 w-4" aria-hidden />
                )
              }
            >
              {dialPhase === 'spinning'
                ? 'Çevriliyor…'
                : dialPhase === 'landed-win'
                  ? 'Kazandın!'
                  : dialPhase === 'landed-loss'
                    ? 'Kaybettin'
                    : noSource
                      ? 'Kaynak skin seç'
                      : noTarget
                        ? 'Hedef seç'
                        : targetTooCheap
                          ? 'Hedef daha pahalı olmalı'
                          : 'Upgrade'}
            </Button>
            <Text
              variant="caption"
              className="mt-1 text-center"
            >
              %85 RTP · Maks. %95 şans · House edge yansıtılır
            </Text>
          </div>

          {error !== null && (
            <div className="w-full rounded-[--radius-sm] bg-[color:var(--color-system-red)]/10 px-3 py-2 text-center text-[12px] text-[color:var(--color-system-red)]">
              {error}
            </div>
          )}
        </Card>

        <TargetPicker
          catalogue={catalogue}
          sourcePriceCC={selectedSource?.skin.priceCC ?? null}
          selectedSkinId={targetSkinId}
          onSelect={setTargetSkinId}
          disabled={dialPhase !== 'idle' || busy}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <PersonalStats />
        <Card variant="solid" padding="md" radius="lg">
          <Heading level="headline" as="h3" className="mb-2">
            Nasıl çalışır?
          </Heading>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-[color:var(--color-label-secondary)]">
            <li>Envanterinden bir skin seç (kaynak).</li>
            <li>Kataloğdan daha pahalı bir skin seç (hedef).</li>
            <li>
              Şans ={' '}
              <code className="rounded bg-[color:var(--color-surface-tertiary)] px-1 font-mono text-[11px]">
                (kaynak / hedef) × 0.85
              </code>
              , maksimum %95.
            </li>
            <li>
              Upgrade&apos;e tıkla. Dial döner, yeşil yayda durursa kazanırsın → hedef
              skin envanterine eklenir. Kırmızıda durursa kaynak skinin kaybolur.
            </li>
            <li>
              Her round HMAC-SHA256 ile imzalı (Provably Fair). Round detayında roll
              değerini ve formülü görebilirsin.
            </li>
          </ol>
        </Card>
      </div>

      <RoundDetailModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        round={selectedRound}
      />
    </section>
  );
}

function SkinPreview({
  skin,
  label,
  fallback,
}: {
  skin: SkinItem | null;
  label: string;
  fallback: string;
}) {
  return (
    <div className="flex w-full max-w-[180px] flex-col items-center gap-1">
      <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      {skin !== null ? (
        <>
          <div className="w-full">
            <SkinThumbnail skin={skin} size="xs" />
          </div>
          <RarityBadge rarity={skin.rarity} size="xs" />
          <div className="w-full truncate text-center text-[11px] font-medium text-[color:var(--color-label-primary)]">
            {skin.name}
          </div>
          <div className="text-[12px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(skin.priceCC)}{' '}
            <span className="text-[9px] font-normal text-[color:var(--color-label-tertiary)]">
              CC
            </span>
          </div>
        </>
      ) : (
        <div className="flex aspect-[16/10] w-full items-center justify-center rounded-[--radius-sm] border border-dashed border-[color:var(--color-separator)] px-2 text-center text-[10px] text-[color:var(--color-label-tertiary)]">
          {fallback}
        </div>
      )}
    </div>
  );
}
