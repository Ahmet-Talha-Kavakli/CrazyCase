'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { SkinExterior, SkinRarity } from '@crazycase/core';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { createInventoryItem, useWallet, type InventoryItem } from '@/lib/store';
import { useContractsStats, type ContractsRoundStat } from '@/lib/contracts-stats';
import { formatCC, rarityColor, rarityLabel } from '@/lib/format';
import { SourceSelector } from './source-selector';
import { TargetPreview } from './target-preview';
import { ContractMachine, type MachinePhase } from './contract-machine';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';
import {
  CONTRACTABLE_RARITIES,
  CONTRACT_INPUT_COUNT,
  nextRarity,
} from './constants';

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

interface Props {
  poolsByRarity: Record<SkinRarity, SerialisedSkin[]>;
}

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface PlayResponse {
  roundId: string;
  wonSkinId: string;
  wonSkin: SerialisedSkin;
  sourceRarity: SkinRarity;
  targetRarity: SkinRarity;
  proof: {
    serverSeedHash: string;
    clientSeed: string;
    nonce: number;
    rngRaw: string;
  };
  endedAt: number;
}

export function ContractsRoom({ poolsByRarity }: Props) {
  const balanceCC = useWallet((s) => s.balanceCC);
  const inventory = useWallet((s) => s.inventory);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const sellInventoryItem = useWallet((s) => s.sellInventoryItem);
  const debit = useWallet((s) => s.debit);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordContractsStat = useContractsStats((s) => s.recordRound);
  const statsHistory = useContractsStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [selectedRarity, setSelectedRarity] = useState<SkinRarity | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [phase, setPhase] = useState<MachinePhase>('idle');
  const [pendingSources, setPendingSources] = useState<InventoryItem[]>([]);
  const [result, setResult] = useState<PlayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState<ContractsRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/contracts/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  // If the inventory changes (e.g. items consumed elsewhere), prune selectedIds.
  useEffect(() => {
    setSelectedIds((prev) => {
      const known = new Set(inventory.map((i) => i.instanceId));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (known.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [inventory]);

  // Switching rarity clears the selection.
  const setRarity = useCallback((r: SkinRarity | null) => {
    setSelectedRarity(r);
    setSelectedIds(new Set());
  }, []);

  const toggleSelected = useCallback(
    (instanceId: string) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(instanceId)) {
          next.delete(instanceId);
        } else {
          if (next.size >= CONTRACT_INPUT_COUNT) return prev;
          next.add(instanceId);
        }
        return next;
      });
    },
    [],
  );

  const selectedItems: InventoryItem[] = useMemo(() => {
    if (selectedRarity === null) return [];
    const byId = new Map(inventory.map((i) => [i.instanceId, i]));
    const out: InventoryItem[] = [];
    for (const id of selectedIds) {
      const item = byId.get(id);
      if (item !== undefined) out.push(item);
    }
    return out;
  }, [inventory, selectedIds, selectedRarity]);

  const inputTotalCC = useMemo(
    () => selectedItems.reduce((sum, it) => sum + it.skin.priceCC, 0n),
    [selectedItems],
  );

  const targetRarity: SkinRarity | null = useMemo(
    () => (selectedRarity !== null ? nextRarity(selectedRarity) : null),
    [selectedRarity],
  );

  const targetPool: SerialisedSkin[] = useMemo(
    () => (targetRarity !== null ? poolsByRarity[targetRarity] : []),
    [poolsByRarity, targetRarity],
  );

  const readyToRun =
    selectedRarity !== null &&
    targetRarity !== null &&
    selectedIds.size === CONTRACT_INPUT_COUNT &&
    session !== null &&
    phase === 'idle';

  // ─── Run the contract ────────────────────────────────────────────────────

  const runContract = useCallback(async () => {
    if (!readyToRun) return;
    if (session === null || selectedRarity === null || targetRarity === null) return;

    setError(null);

    // Snapshot the selected items in a stable order so the machine animation
    // and the settle phase agree on what was sacrificed.
    const sourceItems = selectedItems.slice();
    if (sourceItems.length !== CONTRACT_INPUT_COUNT) return;

    setPendingSources(sourceItems);
    setPhase('sealing');

    // Sell each source — credits CC and removes from inventory — then debit
    // the same total so the wallet nets to zero. We don't gain or lose CC
    // for the source skins; the only outcome that matters is the new skin.
    let creditedTotal = 0n;
    const failedIds: string[] = [];
    for (const item of sourceItems) {
      const price = sellInventoryItem(item.instanceId);
      if (price === null) {
        failedIds.push(item.instanceId);
      } else {
        creditedTotal += price;
      }
    }
    if (failedIds.length > 0) {
      // Roll back the partial credit. addInventoryItem isn't used here because
      // we'd need full original metadata; instead we debit the credited amount
      // to keep balance neutral. The user is told to retry.
      if (creditedTotal > 0n) debit(creditedTotal);
      setPhase('idle');
      setPendingSources([]);
      setError('Bazı kaynak skinler envanterde bulunamadı. Seçimi yenile.');
      return;
    }
    if (creditedTotal > 0n) {
      const ok = debit(creditedTotal);
      if (!ok) {
        // Should never happen — the credit we just performed guarantees room.
        setPhase('idle');
        setPendingSources([]);
        setError('Bakiye düşürülemedi.');
        return;
      }
    }

    // Brief sealing animation, then run the request.
    await sleep(900);
    setPhase('computing');

    let data: PlayResponse;
    try {
      const response = await fetch('/api/games/contracts/round/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          sourceSkinIds: sourceItems.map((s) => s.instanceId),
          sourceRarity: selectedRarity,
        }),
      });
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error ?? `Sözleşme başarısız (${response.status})`);
      }
      data = (await response.json()) as PlayResponse;
    } catch (err) {
      // Refund: re-credit the input total so the wallet is unaffected; the
      // inventory was already burned so we restore it.
      for (const item of sourceItems) {
        addInventoryItem(item);
      }
      setPhase('idle');
      setPendingSources([]);
      setError(err instanceof Error ? err.message : 'Sözleşme başarısız.');
      return;
    }

    // Hold "computing" briefly so the animation reads.
    await sleep(1900);

    setResult(data);
    setSession((s) => (s !== null ? { ...s, nonce: data.proof.nonce } : s));
    setPhase('revealing');

    await sleep(550);
    setPhase('revealed');
  }, [
    readyToRun,
    session,
    selectedRarity,
    targetRarity,
    selectedItems,
    sellInventoryItem,
    debit,
    addInventoryItem,
  ]);

  const settleAndReset = useCallback(
    (outcome: PlayResponse, action: 'keep' | 'sell') => {
      const wonSkin = {
        id: outcome.wonSkin.id,
        name: outcome.wonSkin.name,
        weapon: outcome.wonSkin.weapon,
        exterior: outcome.wonSkin.exterior,
        rarity: outcome.wonSkin.rarity,
        priceCC: BigInt(outcome.wonSkin.priceCC),
        imageUrl: outcome.wonSkin.imageUrl,
        ...(outcome.wonSkin.statTrak === true ? { statTrak: true } : {}),
        ...(outcome.wonSkin.souvenir === true ? { souvenir: true } : {}),
      };
      const outputValueCC = wonSkin.priceCC;
      const inputValueCC = pendingSources.reduce(
        (s, it) => s + it.skin.priceCC,
        0n,
      );

      if (action === 'keep') {
        addInventoryItem(createInventoryItem(wonSkin, 'trade'));
      } else {
        credit(outputValueCC);
      }

      // Record stats + history (always, regardless of keep/sell).
      const stat: ContractsRoundStat = {
        roundId: outcome.roundId,
        sourceRarity: outcome.sourceRarity,
        targetRarity: outcome.targetRarity,
        inputValueCC: inputValueCC.toString(),
        outputValueCC: outputValueCC.toString(),
        profitable: outputValueCC >= inputValueCC,
        wonSkinId: outcome.wonSkin.id,
        wonSkinName: outcome.wonSkin.name,
        wonSkinImageUrl: outcome.wonSkin.imageUrl,
        sourceSummary: uniqueNames(pendingSources),
        serverSeedHash: outcome.proof.serverSeedHash,
        clientSeed: outcome.proof.clientSeed,
        nonce: outcome.proof.nonce,
        rngRaw: outcome.proof.rngRaw,
        endedAt: outcome.endedAt,
      };
      recordContractsStat(stat);

      recordWalletHistory({
        roundId: `contracts-${outcome.roundId}`,
        gameType: 'contracts',
        caseName: `Trade-up · ${rarityLabel(outcome.targetRarity)}`,
        wonSkinName: outcome.wonSkin.name,
        wonSkinRarity: outcome.wonSkin.rarity,
        wonSkinPriceCC: outcome.wonSkin.priceCC,
        costCC: inputValueCC.toString(),
        serverSeedHash: outcome.proof.serverSeedHash,
        clientSeed: outcome.proof.clientSeed,
        nonce: outcome.proof.nonce,
        rngRaw: outcome.proof.rngRaw,
        endedAt: outcome.endedAt,
      });

      // User-facing toast — rarity-tinted via icon colour.
      const color = rarityColor(outcome.targetRarity);
      const profitable = outputValueCC >= inputValueCC;
      const deltaCC = outputValueCC - inputValueCC;
      const deltaLabel =
        deltaCC >= 0n ? `+${formatCC(deltaCC)} CC` : `${formatCC(deltaCC)} CC`;
      const title = `${rarityLabel(outcome.targetRarity)} · ${outcome.wonSkin.name}`;
      if (profitable) {
        toast.success(title, {
          description: `${deltaLabel} · ${action === 'sell' ? 'satıldı' : 'envantere eklendi'}`,
          style: { borderColor: color },
        });
      } else {
        toast(title, {
          description: `${deltaLabel} · ${action === 'sell' ? 'satıldı' : 'envantere eklendi'}`,
          style: { borderColor: color },
        });
      }

      // Reset for the next contract.
      setResult(null);
      setPendingSources([]);
      setSelectedIds(new Set());
      setSelectedRarity(null);
      setPhase('idle');
    },
    [pendingSources, addInventoryItem, credit, recordContractsStat, recordWalletHistory],
  );

  const handleKeep = useCallback(() => {
    if (result !== null) settleAndReset(result, 'keep');
  }, [result, settleAndReset]);

  const handleSell = useCallback(() => {
    if (result !== null) settleAndReset(result, 'sell');
  }, [result, settleAndReset]);

  // ─── Render ──────────────────────────────────────────────────────────────

  const balance = BigInt(balanceCC);
  const counterColor =
    selectedIds.size === CONTRACT_INPUT_COUNT
      ? 'var(--color-system-green)'
      : selectedIds.size === 0
        ? 'var(--color-label-tertiary)'
        : 'var(--color-accent)';

  const machineWonSkin: SerialisedSkin | null = result?.wonSkin ?? null;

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
            Contracts · Trade-Up · Beta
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
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Nonce:</dt>{' '}
                  <dd className="inline tabular-nums">{session.nonce}</dd>
                </div>
              </dl>
            </details>
          )}
        </div>
      </div>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip
          rounds={statsHistory.slice(0, 30)}
          onSelect={(r) => {
            setSelectedRound(r);
            setModalOpen(true);
          }}
        />
      </Card>

      {/* Counter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-4 py-3">
        <div className="flex items-center gap-3">
          <div
            className="text-[28px] font-bold leading-none tabular-nums"
            style={{ color: counterColor }}
          >
            {selectedIds.size}
            <span className="text-[color:var(--color-label-tertiary)]">/{CONTRACT_INPUT_COUNT}</span>
          </div>
          <div className="text-[12px] uppercase tracking-wider text-[color:var(--color-label-secondary)]">
            seçili
            {selectedRarity !== null && (
              <span className="ml-2 font-semibold" style={{ color: rarityColor(selectedRarity) }}>
                {rarityLabel(selectedRarity)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
              Toplam değer
            </div>
            <div className="text-[16px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
              {formatCC(inputTotalCC)} CC
            </div>
          </div>
        </div>
      </div>

      <ContractMachine
        phase={phase}
        sources={pendingSources.length > 0 ? pendingSources : selectedItems}
        wonSkin={machineWonSkin}
        inputTotalCC={
          pendingSources.length > 0
            ? pendingSources.reduce((s, it) => s + it.skin.priceCC, 0n)
            : inputTotalCC
        }
        onAdvance={runContract}
        onKeep={handleKeep}
        onSell={handleSell}
      />

      {error !== null && (
        <div className="rounded-[--radius-md] bg-[color:var(--color-system-red)]/10 px-4 py-3 text-center text-sm text-[color:var(--color-system-red)]">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-3">
          <Heading level="title-3" as="h2">
            Kaynak skinler
          </Heading>
          <Text variant="footnote">
            Tier seç, ardından {CONTRACT_INPUT_COUNT} skin işaretle. Aynı tier&apos;dan olmalı.
          </Text>
          <SourceSelector
            inventory={inventory}
            contractableRarities={CONTRACTABLE_RARITIES}
            selectedRarity={selectedRarity}
            onRarityChange={setRarity}
            selectedIds={selectedIds}
            onToggle={toggleSelected}
          />
        </div>

        <div className="space-y-4">
          <BalanceCard balance={balance} />
          <TargetPreview
            targetRarity={targetRarity}
            pool={targetPool}
            inputTotalCC={inputTotalCC}
          />
          <PersonalStats />
        </div>
      </div>

      <RoundDetailModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        round={selectedRound}
      />
    </section>
  );
}

function BalanceCard({ balance }: { balance: bigint }) {
  return (
    <Card variant="solid" padding="md" radius="lg">
      <Heading level="headline" as="h3" className="mb-2">
        Bakiye
      </Heading>
      <div className="text-[24px] font-bold tabular-nums text-[color:var(--color-label-primary)]">
        {formatCC(balance)}
        <span className="ml-2 text-[12px] font-medium text-[color:var(--color-label-tertiary)]">CC</span>
      </div>
      <div className="mt-1 text-[11px] text-[color:var(--color-label-tertiary)]">
        Sözleşme net bakiye etkisi: 0 CC · Sadece skin takas edilir.
      </div>
    </Card>
  );
}

function uniqueNames(items: InventoryItem[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (!seen.has(it.skin.name)) {
      seen.add(it.skin.name);
      out.push(it.skin.name);
    }
  }
  return out;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
