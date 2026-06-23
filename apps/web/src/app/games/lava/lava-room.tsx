'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@crazycase/ui/lib/cn';
import { useWallet } from '@/lib/store';
import { formatUsd } from '@/lib/format';
import { getOrCreateLavaIdentity, type LavaIdentity } from '@/lib/lava-identity';
import { useLavaStats } from '@/lib/lava-stats';
import { LavaBoard, type CellOccupant } from './lava-board';
import { LavaSidePanel } from './lava-side-panel';
import { LavaTopBar } from './lava-top-bar';
import { LavaBetBar, type BetMode } from './lava-bet-bar';
import { LavaHistory } from './lava-history';
import { LavaLiveBettors, type LiveBettor } from './lava-live-bettors';
import { LavaBetHistory } from './lava-bet-history';
import { ConfettiBurst } from './confetti-burst';
import { playSound } from './lava-audio';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';

type Phase = 'betting' | 'reveal' | 'settled';

interface LavaLayout {
  lavaCells: number[];
  lavaCount: number;
}

interface PlayerMetaWire {
  playerId: string;
  streak: number;
  livesRemaining: number;
}

interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: LiveBettor[];
  currentLayout: LavaLayout | null;
  lavaCountThisRound: number;
  baseMultiplier: number;
  revealOrder: number[];
  history: { roundId: number; layout: LavaLayout }[];
  revealedServerSeed: string | null;
  timings: { bettingMs: number; revealMs: number; settledMs: number };
  playerMeta: Record<string, PlayerMetaWire>;
}

/**
 * Map server pool rarity (which can include knife/glove) onto the local
 * inventory rarity enum (covert is the closest fit for the gold-tier slots).
 */
function mapPoolRarity(r: string): 'milspec' | 'restricted' | 'classified' | 'covert' {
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

const POLL_INTERVAL_MS = 500;
const BIG_WIN_THRESHOLD_CC = 500n;

export function LavaRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const inventory = useWallet((s) => s.inventory);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const setInventory = useWallet((s) => s.setInventory);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const resetWallet = useWallet((s) => s.reset);
  const recordLavaStat = useLavaStats((s) => s.recordRound);
  const statRounds = useLavaStats((s) => s.rounds);
  const lifetimeWageredCC = useLavaStats((s) => s.lifetimeWageredCC);
  const lifetimePayoutCC = useLavaStats((s) => s.lifetimePayoutCC);

  const [identity, setIdentity] = useState<LavaIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [betCC, setBetCC] = useState<bigint>(100n);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [confettiKey, setConfettiKey] = useState(0);
  const [betMode, setBetMode] = useState<BetMode>('cc');
  // Skin mode is now single-source: only the first selected id is used as the
  // wager (the server consumes one inventory row and credits one random skin).
  // We keep selection as an array to stay compatible with the existing picker
  // UI, but the chooser only sends the first id.
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);

  const toggleSkinSelection = useCallback((instanceId: string) => {
    setSelectedSkinIds((prev) =>
      prev.includes(instanceId) ? [] : [instanceId],
    );
  }, []);

  const clearSkinSelection = useCallback(() => setSelectedSkinIds([]), []);

  const settledRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    setIdentity(getOrCreateLavaIdentity());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      try {
        const res = await fetch('/api/games/lava/state');
        if (!res.ok) return;
        const data = (await res.json()) as Snapshot;
        if (!cancelled) setSnap(data);
      } catch {
        // transient
      }
    };
    void fetchState();
    const id = setInterval(fetchState, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  const selfBettor = useMemo(() => {
    if (!snap || !identity) return null;
    return snap.bettors.find((b) => b.playerId === identity.playerId) ?? null;
  }, [snap, identity]);

  const selfMeta = useMemo(() => {
    if (!snap || !identity) return null;
    return snap.playerMeta[identity.playerId] ?? null;
  }, [snap, identity]);

  // Clear local selection at round boundary
  const lastRoundId = useRef<number | null>(null);
  useEffect(() => {
    if (!snap) return;
    if (lastRoundId.current !== snap.roundId) {
      lastRoundId.current = snap.roundId;
      setSelectedCell(null);
    }
  }, [snap]);

  // Phase transition sounds — fires once per phase change.
  const lastPhaseRef = useRef<Phase | null>(null);
  useEffect(() => {
    if (!snap) return;
    if (lastPhaseRef.current === snap.phase) return;
    const prevPhase = lastPhaseRef.current;
    lastPhaseRef.current = snap.phase;
    if (prevPhase === 'betting' && snap.phase === 'reveal') {
      playSound('reveal-start');
    }
    if (snap.phase === 'betting') {
      playSound('round-start');
    }
  }, [snap]);

  // Settlement effect — runs on every snapshot so we can pick up the skin
  // payout that the server mints asynchronously after reveal. The
  // `settledRef` set dedupes per round so we only credit the win once.
  // In skin mode we wait for `wonSkin` to arrive before sealing the dedupe.
  useEffect(() => {
    if (!snap || !identity || !selfBettor) return;
    if (snap.phase !== 'reveal' && snap.phase !== 'settled') return;
    const key = `${snap.roundId}:${selfBettor.playerId}`;
    if (settledRef.current.has(key)) return;

    if (selfBettor.busted) {
      settledRef.current.add(key);
      playSound('bust');
      recordLavaStat({
        roundId: snap.roundId,
        betCC: selfBettor.betCC,
        payoutCC: '0',
        multiplier: selfBettor.multiplier,
        busted: true,
        endedAt: Date.now(),
        firstPickIndex: selfBettor.cellIndex,
      });
      return;
    }

    const payout = BigInt(selfBettor.payoutCC);
    const net = payout - BigInt(selfBettor.betCC);
    if (net <= 0n) return;

    // In skin mode the prize skin lands a few hundred ms after settlement.
    // Stall the dedupe until it arrives so the inventory mint is guaranteed.
    if (selfBettor.mode === 'skin' && !selfBettor.wonSkin) return;

    settledRef.current.add(key);
    if (selfBettor.mode === 'skin' && selfBettor.wonSkin) {
      const ws = selfBettor.wonSkin;
      addInventoryItem({
        instanceId: ws.inventoryId,
        skin: {
          id: ws.id,
          weapon: ws.name.split(' | ')[0] ?? '',
          name: ws.name.split(' | ')[1]?.split(' (')[0] ?? ws.name,
          rarity: mapPoolRarity(ws.rarity),
          exterior: 'FT',
          priceCC: BigInt(ws.priceCC),
          imageUrl: ws.imageUrl,
        },
        acquiredAt: Date.now(),
        source: 'trade',
      });
    } else {
      credit(payout);
    }
    playSound('win');
    setConfettiKey((k) => k + 1);
    recordLavaStat({
      roundId: snap.roundId,
      betCC: selfBettor.betCC,
      payoutCC: selfBettor.payoutCC,
      multiplier: selfBettor.multiplier,
      busted: false,
      endedAt: Date.now(),
      firstPickIndex: selfBettor.cellIndex,
    });
    if (net >= BIG_WIN_THRESHOLD_CC) {
      toast.success(
        `+${formatUsd(net)} kazandın · ${selfBettor.multiplier.toFixed(2)}×`,
      );
    }
  }, [snap, identity, selfBettor, credit, recordLavaStat, addInventoryItem]);

  // ============= Actions =============

  const handlePlaceBet = useCallback(async () => {
    if (!identity || !snap || selectedCell === null) return;
    if (snap.phase !== 'betting') {
      toast.error('Bahis fazı kapalı');
      return;
    }

    // Skin mode is single-source: take the first picked inventory row.
    const sourceInventoryId = betMode === 'skin' ? (selectedSkinIds[0] ?? null) : null;
    const sourceItem = sourceInventoryId
      ? inventory.find((i) => i.instanceId === sourceInventoryId) ?? null
      : null;

    let effectiveBetCC: bigint;
    if (betMode === 'skin') {
      if (!sourceItem) {
        toast.error('Bir skin seç');
        return;
      }
      effectiveBetCC = sourceItem.skin.priceCC;
      if (effectiveBetCC < 10n) {
        toast.error('Skin değeri çok düşük');
        return;
      }
    } else {
      const bal = BigInt(balanceCC);
      if (betCC > bal) {
        toast.error('Yetersiz bakiye');
        return;
      }
      if (betCC < 10n) {
        toast.error('En düşük $0.10');
        return;
      }
      if (!debit(betCC)) {
        toast.error('Bakiyeden düşülemedi');
        return;
      }
      effectiveBetCC = betCC;
    }

    playSound('chip-drop');
    try {
      const res = await fetch('/api/games/lava/bet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: betMode,
          playerId: identity.playerId,
          username: identity.username,
          betCC: betMode === 'cc' ? effectiveBetCC.toString() : undefined,
          sourceInventoryId: betMode === 'skin' ? sourceInventoryId : undefined,
          cellIndex: selectedCell,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        // Rollback: CC mode credits back the stake. Skin mode hasn't touched
        // local inventory yet (server is source of truth for skin consumption).
        if (betMode === 'cc') credit(effectiveBetCC);
        toast.error(data.error ?? 'Bahis başarısız');
      } else if (betMode === 'skin' && sourceInventoryId !== null) {
        // Server DELETEd the source row — drop it from local inventory and
        // clear the picker so the UI updates immediately.
        setInventory(inventory.filter((it) => it.instanceId !== sourceInventoryId));
        clearSkinSelection();
      }
    } catch {
      if (betMode === 'cc') credit(effectiveBetCC);
      toast.error('Bahis başarısız');
    }
  }, [
    identity,
    snap,
    selectedCell,
    betMode,
    betCC,
    balanceCC,
    inventory,
    selectedSkinIds,
    debit,
    credit,
    setInventory,
    clearSkinSelection,
  ]);

  const handlePickCell = useCallback((cellIndex: number) => {
    setSelectedCell(cellIndex);
    playSound('cell-select');
  }, []);

  // ============= Derived state =============

  const phase: Phase = snap?.phase ?? 'betting';
  const lavaCells = snap?.currentLayout?.lavaCells ?? [];
  const lavaCountThisRound = snap?.lavaCountThisRound ?? null;
  const revealOrder = snap?.revealOrder ?? [0, 1, 2, 3, 4, 5, 6, 7];

  const phaseDurationMs =
    snap?.timings[
      phase === 'betting'
        ? 'bettingMs'
        : phase === 'reveal'
          ? 'revealMs'
          : 'settledMs'
    ] ?? 0;
  const msRemaining = snap ? Math.max(0, snap.phaseStartedAt + phaseDurationMs - now) : 0;
  const secondsLeft = Math.max(0, Math.ceil(msRemaining / 1000));

  // Tick sound: exactly once per integer second during last 3s of betting.
  // Uses a ref to dedupe across re-renders within the same second.
  const lastTickedSecondRef = useRef<number>(-1);
  useEffect(() => {
    if (phase !== 'betting') {
      lastTickedSecondRef.current = -1;
      return;
    }
    if (
      secondsLeft <= 3 &&
      secondsLeft > 0 &&
      secondsLeft !== lastTickedSecondRef.current
    ) {
      lastTickedSecondRef.current = secondsLeft;
      playSound('tick');
    }
  }, [phase, secondsLeft]);

  const occupants = useMemo<Record<number, CellOccupant[]>>(() => {
    if (!snap) return {};
    const map: Record<number, CellOccupant[]> = {};
    for (const b of snap.bettors) {
      const arr = map[b.cellIndex] ?? (map[b.cellIndex] = []);
      arr.push({
        playerId: b.playerId,
        username: b.username,
        avatarColor: b.avatarColor,
        isBot: b.isBot,
        isSelf: b.playerId === identity?.playerId,
      });
    }
    return map;
  }, [snap, identity]);

  const streak = selfMeta?.streak ?? 0;
  const livesRemaining = selfMeta?.livesRemaining ?? 5;

  // Server announces baseMultiplier at betting open so the player knows the
  // oran before placing a bet.
  const projectedBase = snap?.baseMultiplier ?? 0;
  const projectedFinal = projectedBase > 0 ? projectedBase * (1 + streak * 0.05) : 0;

  // Cell-picking enabled only during betting and before player has bet.
  const canPick = !!snap && phase === 'betting' && !selfBettor;
  const selectedSkinValueCC = useMemo(
    () =>
      inventory
        .filter((i) => selectedSkinIds.includes(i.instanceId))
        .reduce((sum, i) => sum + i.skin.priceCC, 0n),
    [inventory, selectedSkinIds],
  );
  const effectiveBetCC = betMode === 'skin' ? selectedSkinValueCC : betCC;
  const canPlaceBet =
    canPick &&
    selectedCell !== null &&
    effectiveBetCC >= 10n &&
    (betMode === 'skin' || BigInt(balanceCC) >= betCC);

  // Reveal-time shake when player's cell burns
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (phase === 'reveal' && selfBettor?.busted) {
      setShake(true);
      const t = setTimeout(() => setShake(false), 600);
      return () => clearTimeout(t);
    }
  }, [phase, selfBettor?.busted]);

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        disabled: phase !== 'betting' || betMode !== 'skin',
      }}
    >
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pb-4 pt-2">
      <header className="flex items-center justify-between">
        <h1
          style={{
            fontFamily: 'var(--font-display), system-ui, sans-serif',
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: '0.01em',
            lineHeight: 1,
            color: '#fff',
            textShadow: '0 2px 14px rgba(239, 68, 68, 0.28)',
            margin: 0,
          }}
        >
          LAVA
        </h1>
        <button
          type="button"
          onClick={() => {
            if (window.confirm('Cüzdanını sıfırla? Bakiyen $100.00 + 15 skin olur.')) {
              resetWallet();
              window.location.reload();
            }
          }}
          className="rounded-md border border-dashed border-[var(--color-border-default)] bg-[var(--color-surface-primary)] px-2.5 py-1 text-[10px] font-semibold text-[var(--color-label-tertiary)] transition-colors hover:text-[var(--color-label-primary)]"
        >
          🎁 Test: 15 skin sıfırla
        </button>
      </header>

      {/* Top bar — only Can, centered */}
      <LavaTopBar livesRemaining={livesRemaining} streakActive={streak > 0} />

      {/* History strip */}
      <LavaHistory history={snap?.history ?? []} />

      {/* Main game card — board + side panel + bet bar in one elevated container */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
        <div className="rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface-primary)] p-4 shadow-md sm:p-5">
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[120px_1fr] sm:gap-4">
            {/* Left side panel */}
            <LavaSidePanel
              phase={phase}
              lavaCount={lavaCountThisRound}
              multiplier={projectedFinal}
              streak={streak}
              secondsLeft={secondsLeft}
            />

            {/* Board */}
            <div className={cn('relative', shake && 'animate-lava-shake')}>
              <LavaBoard
                phase={phase}
                selectedCell={selfBettor ? selfBettor.cellIndex : selectedCell}
                lavaCells={lavaCells}
                revealOrder={revealOrder}
                canPick={canPick}
                busted={!!selfBettor?.busted}
                won={!!selfBettor && !selfBettor.busted && selfBettor.settled}
                phaseStartedAt={snap?.phaseStartedAt ?? 0}
                occupants={occupants}
                onPickCell={handlePickCell}
              />
              <ConfettiBurst trigger={confettiKey} />
            </div>
          </div>

          {/* Bet bar */}
          <div className="mt-4">
            <LavaBetBar
              mode={betMode}
              setMode={setBetMode}
              betCC={betCC}
              setBetCC={setBetCC}
              balanceCC={BigInt(balanceCC)}
              inventory={inventory}
              selectedSkinIds={selectedSkinIds}
              toggleSkinSelection={toggleSkinSelection}
              clearSkinSelection={clearSkinSelection}
              canBet={canPlaceBet}
              hasBetThisRound={!!selfBettor}
              isWaiting={phase !== 'betting'}
              busted={!!selfBettor?.busted}
              wonPayoutCC={
                selfBettor && !selfBettor.busted && selfBettor.settled
                  ? BigInt(selfBettor.payoutCC)
                  : 0n
              }
              isAutoBet={!!selfBettor?.isAutoBet}
              selectedCell={selfBettor ? selfBettor.cellIndex : selectedCell}
              onPlaceBet={handlePlaceBet}
            />
          </div>
        </div>

        {/* Right side: live bettors + bet history */}
        <div className="flex flex-col gap-3">
          <LavaLiveBettors
            bettors={snap?.bettors ?? []}
            selfPlayerId={identity?.playerId ?? null}
          />
          <LavaBetHistory
            rounds={statRounds}
            lifetimeWageredCC={lifetimeWageredCC}
            lifetimePayoutCC={lifetimePayoutCC}
          />
        </div>
      </div>
    </div>
    </InventorySelectionProvider>
  );
}
