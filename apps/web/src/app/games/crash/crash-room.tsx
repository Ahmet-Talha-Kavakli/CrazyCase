'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { multiplierAt } from '@crazycase/game-crash';
import { useWallet } from '@/lib/store';
import { useCrashStats } from '@/lib/crash-stats';
import { formatUsd } from '@/lib/format';
import { getOrCreateCrashIdentity, type CrashIdentity } from '@/lib/crash-identity';
import {
  sfxBet, sfxCashout, sfxCrash, sfxCountdown, sfxRoundStart,
  unlockAudio,
  startRisingTone, updateRisingTone, stopRisingTone,
} from '@/lib/crash-audio';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { useGlobalSidebar } from '@/lib/global-sidebar-store';
import { CrashChart, type ChartPhase } from './crash-chart';
import { CrashFX, type CrashFXHandle } from './crash-fx';
import { BetSlots, type BetMode, type BetSlotState } from './bet-slots';
import { HistoryStrip, type HistoryStripItem } from './history-strip';
import { LiveBettors, type LiveBettor } from './live-bettors';
import { crashWin, crashLoss, crashInfo, crashWarn } from './crash-toast';
import type { Phase } from '@/lib/crash-room';

interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: LiveBettor[];
  crashPoint: number | null;
  revealedServerSeed: string | null;
  history: { roundId: number; crashPoint: number }[];
  timings: { bettingMs: number; crashedMs: number };
}

const POLL_INTERVAL_MS = 250;
const BIG_WIN_THRESHOLD_CC = 1_000n;

function defaultSlot(slot: number, mode: BetMode = 'cc'): BetSlotState {
  return {
    slot,
    mode,
    betInput: '1.00',
    autoCashoutInput: '2.00',
    activeBetCC: 0n,
    cashedOut: false,
    cashedOutAt: null,
    payoutCC: 0n,
    pendingBet: false,
    cashoutPendingAt: null,
    selectedSkinIds: [],
    selectedSkinValueCC: 0n,
  };
}

/**
 * Cashout commitment delay — Aviator-style. After the user clicks ÇEK, the
 * multiplier keeps climbing for this many ms before the actual cashout fires.
 * The user CANNOT undo the click; if the round crashes during the window, the
 * bet busts. This adds tension and prevents trivial top-of-curve sniping.
 */
const CASHOUT_DELAY_MS = 1000;

export function CrashRoom() {
  const { isSignedIn } = useUser();
  // Sync the crash full-bleed container with the global inventory sidebar's
  // open/closed state so the page never leaves dead space under the sidebar.
  const sidebarOpen = useGlobalSidebar((s) => s.isOpen);
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordCrashStat = useCrashStats((s) => s.recordRound);

  const [identity, setIdentity] = useState<CrashIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  // Always have both slots; the user fills/empties them per round.
  const [slots, setSlots] = useState<BetSlotState[]>([defaultSlot(0), defaultSlot(1)]);
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);
  const [liveMultiplier, setLiveMultiplier] = useState(1.0);

  const rafRef = useRef<number | null>(null);
  const lastSettledRoundId = useRef<number | null>(null);
  const announcedCashouts = useRef<Set<string>>(new Set());
  const fxRef = useRef<CrashFXHandle | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const lastCountdownSecRef = useRef<number>(-1);
  const lastSeenPhaseRef = useRef<Phase | null>(null);

  // ---- Bootstrap ----
  useEffect(() => { initialiseIfNeeded(); }, [initialiseIfNeeded]);
  useEffect(() => { setIdentity(getOrCreateCrashIdentity()); }, []);
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Lock page scroll while the Crash room is mounted — the room is a fixed
  // viewport-sized cockpit, so any document-level scroll would just push the
  // chrome around behind it.
  useEffect(() => {
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
    };
  }, []);

  // ---- State polling ----
  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      try {
        const response = await fetch('/api/games/crash/state', { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as Snapshot;
        if (cancelled) return;
        setSnap(data);
      } catch { /* transient blip */ }
    };
    void fetchState();
    const id = setInterval(fetchState, POLL_INTERVAL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // ---- Live multiplier tick ----
  useEffect(() => {
    if (snap === null) return;
    if (snap.phase !== 'running') {
      setLiveMultiplier(
        snap.phase === 'crashed' && snap.crashPoint !== null ? snap.crashPoint : 1.0,
      );
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }
    const tick = () => {
      const elapsed = (Date.now() - snap.phaseStartedAt) / 1000;
      const raw = multiplierAt(elapsed);
      const cp = snap.crashPoint;
      const m = cp !== null && raw > cp ? cp : raw;
      setLiveMultiplier(m);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [snap]);

  // ---- Phase transitions: sound + FX ----
  useEffect(() => {
    if (snap === null) return;
    const prev = lastSeenPhaseRef.current;
    if (prev === snap.phase) return;
    lastSeenPhaseRef.current = snap.phase;
    if (prev === null) return;

    if (snap.phase === 'running') {
      sfxRoundStart();
      startRisingTone();
    }
    if (snap.phase === 'crashed') {
      stopRisingTone();
      sfxCrash();
      fxRef.current?.flashCrash();
      fxRef.current?.shakeScreen('hard');
    }
    if (snap.phase === 'betting') {
      stopRisingTone();
    }
  }, [snap?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (snap?.phase !== 'running') return;
    updateRisingTone(liveMultiplier);
  }, [liveMultiplier, snap?.phase]);

  useEffect(() => () => { stopRisingTone(); }, []);

  // ---- Countdown audio (last 3 seconds of betting) ----
  useEffect(() => {
    if (snap === null || snap.phase !== 'betting') {
      lastCountdownSecRef.current = -1;
      return;
    }
    const id = setInterval(() => {
      const bettingMs = snap.timings?.bettingMs ?? 10000;
      const remaining = bettingMs - (Date.now() - snap.phaseStartedAt);
      const sec = Math.ceil(remaining / 1000);
      if (sec > 0 && sec <= 3 && sec !== lastCountdownSecRef.current) {
        lastCountdownSecRef.current = sec;
        sfxCountdown();
      }
    }, 120);
    return () => clearInterval(id);
  }, [snap?.phase, snap?.phaseStartedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Derived: my bets across slots (server snapshot → slot map) ----
  // Server playerId = `userId:slot`; identity.playerId = userId.
  const myBetsFromServer = useMemo(() => {
    if (snap === null || identity === null) return new Map<number, LiveBettor>();
    const map = new Map<number, LiveBettor>();
    for (const b of snap.bettors) {
      const parts = b.playerId.split(':');
      const playerUid = parts[0];
      const slotPart = parts[1];
      if (playerUid === identity.playerId) {
        const slot = slotPart !== undefined ? parseInt(slotPart, 10) : 0;
        if (!Number.isNaN(slot)) map.set(slot, b);
      }
    }
    return map;
  }, [snap, identity]);

  // ---- Slot/server sync ----
  const lastSyncedRoundId = useRef<number | null>(null);
  useEffect(() => {
    if (snap === null) return;
    const roundChanged = lastSyncedRoundId.current !== snap.roundId;
    lastSyncedRoundId.current = snap.roundId;

    setSlots((prev) => prev.map((s) => {
      const serverBet = myBetsFromServer.get(s.slot);
      if (serverBet) {
        const serverCashedOut = serverBet.cashedOutAt !== null;
        const keepClientCashout = s.cashedOut && !serverCashedOut;
        // Server'dan yeni auto-cashout geldi (client'ta henüz cashed değil) — FX tetikle.
        if (serverCashedOut && !s.cashedOut && !keepClientCashout) {
          const mult = serverBet.cashedOutAt!;
          const payout = BigInt(serverBet.payoutCC);
          const net = payout - BigInt(serverBet.betCC);
          sfxCashout(mult);
          fxRef.current?.flashWin();
          fxRef.current?.shakeScreen('soft');
          const c = chartContainerRef.current;
          if (c !== null) {
            const rect = c.getBoundingClientRect();
            fxRef.current?.fireConfetti({
              x: rect.width * 0.5,
              y: rect.height * 0.4,
              intensity: Math.min(2, 0.8 + mult * 0.15),
            });
            if (net > 0n) {
              fxRef.current?.floatDelta({
                text: `+${formatUsd(net)}`,
                x: rect.width * 0.5,
                y: rect.height * 0.3,
                color: '#14b85b',
              });
            }
          }
          crashWin(`${mult.toFixed(2)}× otomatik · +${formatUsd(net)}`);
        }
        return {
          ...s,
          activeBetCC: BigInt(serverBet.betCC),
          cashedOut: keepClientCashout ? s.cashedOut : serverCashedOut,
          cashedOutAt: keepClientCashout ? s.cashedOutAt : serverBet.cashedOutAt,
          payoutCC: keepClientCashout ? s.payoutCC : BigInt(serverBet.payoutCC),
          pendingBet: false,
          // Server cashout geldiyse pending'i de temizle
          cashoutPendingAt: serverCashedOut ? null : s.cashoutPendingAt,
        };
      }
      if (roundChanged) {
        return {
          ...s,
          activeBetCC: 0n,
          cashedOut: false,
          cashedOutAt: null,
          payoutCC: 0n,
          pendingBet: false,
        };
      }
      return s;
    }));
  }, [myBetsFromServer, snap?.roundId, snap]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Settlement: round crashed → reset slots + record stats ----
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'crashed') return;
    if (lastSettledRoundId.current === snap.roundId) return;
    lastSettledRoundId.current = snap.roundId;
    announcedCashouts.current = new Set();

    let totalPayout = 0n;
    let totalBet = 0n;
    const cashedMults: number[] = [];
    for (const [, bet] of myBetsFromServer) {
      const payout = BigInt(bet.payoutCC);
      const stake = BigInt(bet.betCC);
      totalPayout += payout;
      totalBet += stake;
      // Skin-mode payouts are credited as inventory skins (handled in
      // executeCashout via wonSkin). Only CC-mode wins move the CC balance.
      if (payout > 0n && bet.mode !== 'skin') credit(payout);
      if (bet.cashedOutAt !== null) cashedMults.push(bet.cashedOutAt);
      recordCrashStat({
        roundId: snap.roundId,
        betCC: bet.betCC,
        payoutCC: bet.payoutCC,
        multiplier: bet.cashedOutAt ?? snap.crashPoint ?? 0,
        busted: bet.cashedOutAt === null,
        endedAt: Date.now(),
      });
      recordWalletHistory({
        roundId: `crash-${snap.roundId}-${bet.playerId}`,
        gameType: 'crash',
        caseName: 'Crash',
        wonSkinName: bet.cashedOutAt !== null
          ? `${bet.cashedOutAt.toFixed(2)}× cashed`
          : `Bust @ ${snap.crashPoint?.toFixed(2)}×`,
        wonSkinRarity: bet.cashedOutAt !== null ? 'covert' : 'classified',
        wonSkinPriceCC: bet.payoutCC,
        costCC: bet.betCC,
        serverSeedHash: snap.serverSeedHash,
        clientSeed: `round-${snap.roundId}`,
        nonce: snap.nonce,
        rngRaw: '',
        endedAt: Date.now(),
      });
    }

    if (totalBet > 0n) {
      const net = totalPayout - totalBet;
      if (net > 0n) {
        crashWin(
          cashedMults.length > 1
            ? `${cashedMults.length} bahis çekildi · +${formatUsd(net)}`
            : `${cashedMults[0]?.toFixed(2)}× · +${formatUsd(net)}`,
        );
      } else if (totalPayout === 0n) {
        crashLoss(`${snap.crashPoint?.toFixed(2)}× patladı · −${formatUsd(totalBet)}`);
      }
    }

    setSlots((prev) => prev.map((s) => ({
      ...s,
      activeBetCC: 0n,
      cashedOut: false,
      cashedOutAt: null,
      payoutCC: 0n,
      pendingBet: false,
      selectedSkinIds: s.slot === 0 ? [] : s.selectedSkinIds,
      selectedSkinValueCC: s.slot === 0 ? 0n : s.selectedSkinValueCC,
    })));
    setSelectedSkinIds([]);
  }, [snap, identity, credit, recordCrashStat, recordWalletHistory, myBetsFromServer]);

  // ---- Other big winners toast ----
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'running') return;
    for (const bettor of snap.bettors) {
      const isMine =
        bettor.playerId.startsWith(`${identity.playerId}:`) ||
        bettor.playerId === identity.playerId;
      if (isMine) continue;
      if (bettor.cashedOutAt === null) continue;
      const key = `${snap.roundId}-${bettor.playerId}`;
      if (announcedCashouts.current.has(key)) continue;
      const net = BigInt(bettor.payoutCC) - BigInt(bettor.betCC);
      if (net < BIG_WIN_THRESHOLD_CC) continue;
      announcedCashouts.current.add(key);
      crashInfo(`${bettor.username} · ${bettor.cashedOutAt.toFixed(2)}× · +${formatUsd(net)}`);
    }
  }, [snap, identity]);

  // ---- Wallet sync ----
  const balance = BigInt(balanceCC);

  // ---- History ----
  const historyItems: HistoryStripItem[] = useMemo(() => {
    if (snap === null) return [];
    return snap.history.map((h) => ({
      roundId: `r-${h.roundId}`,
      roundNumber: h.roundId,
      multiplier: h.crashPoint,
    }));
  }, [snap]);

  // ---- Skin selection summary (slot 0 only) ----
  const selectedSkinValueCC = useMemo(() => {
    const ids = new Set(selectedSkinIds);
    return inventory
      .filter((it) => ids.has(it.instanceId))
      .reduce((sum, it) => sum + it.skin.priceCC, 0n);
  }, [inventory, selectedSkinIds]);

  useEffect(() => {
    setSlots((prev) => prev.map((s) => s.slot === 0
      ? { ...s, selectedSkinIds, selectedSkinValueCC }
      : s));
  }, [selectedSkinIds, selectedSkinValueCC]);

  // ---- Slot actions ----
  const handleSlotChange = useCallback((slot: number, patch: Partial<BetSlotState>) => {
    setSlots((prev) => prev.map((s) => s.slot === slot ? { ...s, ...patch } : s));
  }, []);

  // ---- Place bet ----
  const placeBet = useCallback(async (slotIdx: number) => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'betting') { crashWarn('Bahis penceresi kapalı'); return; }
    const slot = slots.find((s) => s.slot === slotIdx);
    if (!slot) return;
    if (slot.activeBetCC > 0n || slot.pendingBet) {
      crashWarn('Bu slot için zaten bahis koydun');
      return;
    }
    const bet = slot.mode === 'skin'
      ? slot.selectedSkinValueCC
      : (parseUsdInput(slot.betInput) ?? 0n);
    const auto = parseMultiplier(slot.autoCashoutInput);

    if (bet < 10n) { crashWarn('Minimum bahis $0.10'); return; }
    if (slot.mode === 'cc' && bet > balance) { crashLoss('Bakiye yetersiz'); return; }
    if (slot.mode === 'skin' && slot.selectedSkinIds.length === 0) {
      crashWarn('Envanterinden en az bir skin seç');
      return;
    }
    if (slot.mode === 'skin' && slotIdx !== 0) {
      crashWarn('Skin modu sadece 1. bahis slotunda');
      return;
    }

    if (slot.mode === 'cc') {
      const ok = debit(bet);
      if (!ok) { crashLoss('Bakiyeden düşülemedi'); return; }
    }

    // Optimistic: set activeBetCC immediately so the cashout button can
    // compute a meaningful projected payout BEFORE the server snap returns.
    // Without this, the cashout label would render "ÇEK · $0.00" until the
    // first poll (which can be up to 250ms after the round starts).
    handleSlotChange(slotIdx, { pendingBet: true, activeBetCC: bet });
    sfxBet();

    // Skin mode uses a single source inventory row as the wager.
    const sourceInventoryId = slot.mode === 'skin'
      ? (slot.selectedSkinIds[0] ?? null)
      : null;

    try {
      const baseBody = slot.mode === 'cc'
        ? { mode: 'cc', betCC: bet.toString(), autoCashout: auto ?? undefined, slot: slotIdx }
        : { mode: 'skin', sourceInventoryId, autoCashout: auto ?? undefined, slot: slotIdx };
      const body = {
        ...baseBody,
        clientPlayerId: identity.playerId,
        clientUsername: identity.username,
      };
      const response = await fetch('/api/games/crash/bet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Bahis reddedildi (${response.status})`);
      }
      void fetch('/api/games/crash/state', { cache: 'no-store' })
        .then((r) => r.ok ? r.json() : null)
        .then((d) => { if (d) setSnap(d); })
        .catch(() => {});
      // Skin mode: server already DELETEd the source inventory row. Drop it
      // from the local store so the sidebar updates immediately.
      if (slot.mode === 'skin' && sourceInventoryId !== null) {
        setInventory(inventory.filter((it) => it.instanceId !== sourceInventoryId));
        setSelectedSkinIds([]);
      }
    } catch (err) {
      if (slot.mode === 'cc') credit(bet);
      handleSlotChange(slotIdx, { pendingBet: false });
      crashLoss(err instanceof Error ? err.message : 'Bahis koyulamadı');
    }
  }, [snap, identity, slots, balance, debit, credit, handleSlotChange, inventory, setInventory]);

  // ---- Cancel bet (betting phase only) ----
  const cancelBet = useCallback(async (slotIdx: number) => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'betting') { crashWarn('Round başladı, iptal edemezsin'); return; }
    const slot = slots.find((s) => s.slot === slotIdx);
    if (!slot) return;
    if (slot.activeBetCC === 0n && !slot.pendingBet) {
      crashWarn('İptal edilecek bahis yok');
      return;
    }

    // Optimistic: snap stake back to wallet immediately. If server rejects,
    // we re-debit and surface the error.
    const stakeCC = slot.activeBetCC;
    const prevSlot = { ...slot };
    handleSlotChange(slotIdx, {
      activeBetCC: 0n,
      pendingBet: false,
      cashedOut: false,
      cashedOutAt: null,
      payoutCC: 0n,
    });
    if (slot.mode === 'cc' && stakeCC > 0n) credit(stakeCC);

    try {
      const response = await fetch('/api/games/crash/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientPlayerId: identity.playerId, slot: slotIdx }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        refundCC?: string;
      };
      if (!response.ok || data.ok !== true) {
        // Roll back optimistic credit + slot state.
        if (slot.mode === 'cc' && stakeCC > 0n) debit(stakeCC);
        handleSlotChange(slotIdx, prevSlot);
        crashLoss(data.error ?? 'İptal başarısız');
        return;
      }
      // Force a snapshot refresh so the bettor disappears from the live list.
      void fetch('/api/games/crash/state', { cache: 'no-store' })
        .then((r) => r.ok ? r.json() : null)
        .then((d) => { if (d) setSnap(d); })
        .catch(() => {});
      if (slot.mode === 'skin') {
        window.dispatchEvent(new Event('cc-inventory-refresh'));
      }
    } catch (err) {
      if (slot.mode === 'cc' && stakeCC > 0n) debit(stakeCC);
      handleSlotChange(slotIdx, prevSlot);
      crashLoss(err instanceof Error ? err.message : 'İptal başarısız');
    }
  }, [snap, identity, slots, credit, debit, handleSlotChange]);

  // ---- Cashout (two-stage: request → countdown → execute) ----
  // Stage 1: user clicks ÇEK. We lock the slot into a "pending" commitment
  // by stamping cashoutPendingAt = now. The multiplier keeps climbing in the
  // background. The user can NOT cancel — if the round crashes during the
  // CASHOUT_DELAY_MS window, the bet busts.
  // Stage 2: a useEffect below watches for slots whose cashoutPendingAt has
  // matured (now - pendingAt >= CASHOUT_DELAY_MS) and fires the actual cashout.
  const requestCashout = useCallback((slotIdx: number) => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'running') return;
    const slot = slots.find((s) => s.slot === slotIdx);
    if (!slot || slot.activeBetCC === 0n || slot.cashedOut || slot.cashoutPendingAt !== null) return;
    handleSlotChange(slotIdx, { cashoutPendingAt: Date.now() });
  }, [snap, identity, slots, handleSlotChange]);

  const executeCashout = useCallback(async (slotIdx: number) => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'running') return;
    const slot = slots.find((s) => s.slot === slotIdx);
    if (!slot || slot.activeBetCC === 0n || slot.cashedOut) return;

    const currentMult = liveMultiplier;
    const projected = (slot.activeBetCC * BigInt(Math.round(currentMult * 100))) / 100n;
    const net = projected - slot.activeBetCC;

    handleSlotChange(slotIdx, {
      cashedOut: true,
      cashedOutAt: currentMult,
      payoutCC: projected,
    });

    sfxCashout(currentMult);
    fxRef.current?.flashWin();
    fxRef.current?.shakeScreen('soft');
    const c = chartContainerRef.current;
    if (c !== null) {
      const rect = c.getBoundingClientRect();
      fxRef.current?.fireConfetti({
        x: rect.width * 0.5,
        y: rect.height * 0.4,
        intensity: Math.min(2, 0.8 + currentMult * 0.15),
      });
      if (net > 0n) {
        fxRef.current?.floatDelta({
          text: `+${formatUsd(net)}`,
          x: rect.width * 0.5,
          y: rect.height * 0.3,
          color: '#14b85b',
        });
      }
    }

    try {
      const response = await fetch('/api/games/crash/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientPlayerId: identity.playerId, slot: slotIdx }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        multiplier?: number;
        payoutCC?: string;
        busted?: boolean;
        wonSkin?: {
          id: string;
          inventoryId: string;
          name: string;
          imageUrl: string;
          rarity: string;
          priceCC: string;
        } | null;
      };
      if (data.code === 'busted_in_flight' || (data.busted === true && data.ok === false)) {
        handleSlotChange(slotIdx, { cashedOut: false, cashedOutAt: null, payoutCC: 0n });
        crashLoss('Çok geç! Round patladı');
        return;
      }
      if (!response.ok) {
        handleSlotChange(slotIdx, { cashedOut: false, cashedOutAt: null, payoutCC: 0n });
        crashLoss(data.error ?? 'Çekiş reddedildi');
      } else if (data.multiplier !== undefined && data.payoutCC !== undefined) {
        handleSlotChange(slotIdx, {
          cashedOutAt: data.multiplier,
          payoutCC: BigInt(data.payoutCC),
        });
        // Skin mode: server credited a random pool skin — add it to the
        // local inventory so the sidebar reflects the win immediately.
        if (slot.mode === 'skin' && data.wonSkin) {
          const ws = data.wonSkin;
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
        }
      }
    } catch (err) {
      handleSlotChange(slotIdx, { cashedOut: false, cashedOutAt: null, payoutCC: 0n });
      crashLoss(err instanceof Error ? err.message : 'Çekiş başarısız');
    }
  }, [snap, identity, slots, liveMultiplier, handleSlotChange, addInventoryItem]);

  // ---- Derived for chart ----
  const phase: Phase = snap?.phase ?? 'betting';
  const chartPhase: ChartPhase = phase;

  // Fake bots — decorative live bettors so the panel never looks empty.
  // Deterministic per roundId; resolve cashout/bust against liveMultiplier.
  const fakeBots = useFakeBots(snap?.roundId, liveMultiplier, phase, snap?.crashPoint ?? null);
  const mergedBettors = useMemo(() => {
    const real = snap?.bettors ?? [];
    return [...real, ...fakeBots];
  }, [snap?.bettors, fakeBots]);
  const crashPoint = phase === 'crashed' ? (snap?.crashPoint ?? null) : null;
  const slot0 = slots.find((s) => s.slot === 0);

  // ---- Cashout commitment maturity watcher ----
  // When a slot has cashoutPendingAt set, wait until CASHOUT_DELAY_MS has
  // elapsed and then fire the actual cashout. If the round transitions to
  // 'crashed' before maturity, the slot busts (no execute) — the player took
  // the risk by committing.
  useEffect(() => {
    if (phase !== 'running') return;
    const pendingSlots = slots.filter((s) => s.cashoutPendingAt !== null && !s.cashedOut);
    if (pendingSlots.length === 0) return;

    const timers: number[] = [];
    for (const ps of pendingSlots) {
      const wait = Math.max(0, CASHOUT_DELAY_MS - (Date.now() - (ps.cashoutPendingAt ?? Date.now())));
      const t = window.setTimeout(() => { void executeCashout(ps.slot); }, wait);
      timers.push(t);
    }
    return () => { for (const t of timers) window.clearTimeout(t); };
  }, [phase, slots, executeCashout]);

  // Reset pending state on round transitions so a stale pending from the
  // previous round can't leak into the new one.
  useEffect(() => {
    if (phase === 'betting' || phase === 'crashed') {
      setSlots((prev) => prev.map((s) => s.cashoutPendingAt !== null ? { ...s, cashoutPendingAt: null } : s));
    }
  }, [phase]);

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        disabled: (slot0?.activeBetCC ?? 0n) > 0n || slot0?.pendingBet === true || phase !== 'betting',
      }}
    >
      <div
        className="fixed bottom-0 top-0 z-30 flex min-w-0 transition-[left,right] duration-300"
        style={{
          left: sidebarOpen ? 300 : 0,
          right: 'var(--cc-nav-w, 0px)',
          background: 'var(--color-surface-page)',
          fontFamily: 'var(--font-outfit)',
        }}
      >
        {/* Center column: history + chart + bets */}
        <div className="flex min-w-0 flex-1 flex-col">
          <HistoryStrip rounds={historyItems} />

          <div ref={chartContainerRef} className="relative flex-1 min-h-0">
            <CrashChart
              phase={chartPhase}
              phaseStartedAt={snap?.phaseStartedAt ?? Date.now()}
              bettingDurationMs={snap?.timings?.bettingMs ?? 10000}
              crashedDurationMs={snap?.timings?.crashedMs ?? 4000}
              crashPoint={crashPoint}
            />
            <CrashFX containerRef={chartContainerRef} handleRef={fxRef} />
          </div>

          <BetSlots
            phase={chartPhase}
            balance={balance}
            liveMultiplier={liveMultiplier}
            signedIn={isSignedIn === true}
            sessionReady={snap !== null && identity !== null}
            slots={slots}
            onSlotChange={handleSlotChange}
            onPlaceBet={placeBet}
            onCancelBet={cancelBet}
            onCashout={requestCashout}
          />
        </div>

        {/* Right column: live bettors */}
        <div style={{ width: 280, flexShrink: 0 }}>
          <LiveBettors
            bettors={mergedBettors}
            myPlayerId={identity?.playerId ?? null}
            isRoundActive={phase !== 'crashed'}
          />
        </div>
      </div>
    </InventorySelectionProvider>
  );
}

// ============================================================
// FAKE BETTORS — client-side decorative bots so the live bettors panel never
// feels empty. They appear at round start with a randomised bet, then resolve
// when the round crashes (cashed at a target multiplier, or busted).
// Bot state is deterministic per round so re-renders don't shuffle the list.
// ============================================================

const BOT_USERNAMES = [
  'KnifeKing', 'ProGamer', 'LuckyShot', 'CSPlayer42', 'SkinMaster',
  'NinjaGG', 'KaramBoss', 'GoldenAK', 'BetMaster', 'FastClick',
  'AlphaWolf', 'PhantomX', 'ChromaPro', 'NeonBlade', 'CryptoKid',
  'SilentHunt', 'FuriousK', 'BulletTime', 'ZenithGG', 'ApexCS',
  'RoyalFlush', 'Velocity', 'Cypher', 'Specter', 'BinaryBet',
];

interface FakeBot {
  playerId: string;
  username: string;
  betCC: bigint;
  /** Target multiplier at which the bot intends to cash out (1.10–8.00). */
  targetMult: number;
}

/**
 * Generates a deterministic, per-round set of bots. Same roundId → same bots.
 * Each round gets 8–15 bots with bet sizes biased toward small amounts (a few
 * whales at the top). Targets follow a heavy-tail: most bots cash early.
 */
function generateBotsForRound(roundId: number): FakeBot[] {
  // Seeded PRNG (mulberry32) so the list is stable across re-renders.
  let s = roundId * 2654435761 >>> 0;
  const rand = (): number => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const count = 8 + Math.floor(rand() * 8); // 8..15
  const bots: FakeBot[] = [];
  for (let i = 0; i < count; i++) {
    const username = BOT_USERNAMES[Math.floor(rand() * BOT_USERNAMES.length)]! + Math.floor(rand() * 99);
    // Bet sizes: log-normal-ish — most $1-$20, a few $100-$500.
    const r = rand();
    let bet: bigint;
    if (r < 0.55) bet = BigInt(50 + Math.floor(rand() * 950));        // $0.50 - $10
    else if (r < 0.85) bet = BigInt(1000 + Math.floor(rand() * 4000));// $10 - $50
    else if (r < 0.97) bet = BigInt(5000 + Math.floor(rand() * 15000));// $50 - $200
    else bet = BigInt(20000 + Math.floor(rand() * 80000));            // $200 - $1000
    // Targets: heavy tail — most bots cash at 1.20-2.50
    const tr = rand();
    const targetMult = tr < 0.70 ? 1.20 + rand() * 1.30
                     : tr < 0.92 ? 2.50 + rand() * 2.50
                     : 5.00 + rand() * 15.00;
    bots.push({
      playerId: `bot:${roundId}:${i}`,
      username,
      betCC: bet,
      targetMult: Math.round(targetMult * 100) / 100,
    });
  }
  return bots;
}

/**
 * Hook: returns a list of LiveBettor entries representing the bots for the
 * current round, resolved against the live multiplier. Bots cash out at their
 * target multiplier or bust at the crash point.
 */
function useFakeBots(
  roundId: number | undefined,
  liveMultiplier: number,
  phase: Phase,
  crashPoint: number | null,
): LiveBettor[] {
  return useMemo(() => {
    if (roundId === undefined) return [];
    const bots = generateBotsForRound(roundId);
    return bots.map((b): LiveBettor => {
      let cashedOutAt: number | null = null;
      let payoutCC = '0';
      if (phase === 'running' && b.targetMult <= liveMultiplier && (crashPoint === null || b.targetMult < crashPoint)) {
        cashedOutAt = b.targetMult;
        payoutCC = ((b.betCC * BigInt(Math.round(b.targetMult * 100))) / 100n).toString();
      } else if (phase === 'crashed' && crashPoint !== null) {
        if (b.targetMult < crashPoint) {
          cashedOutAt = b.targetMult;
          payoutCC = ((b.betCC * BigInt(Math.round(b.targetMult * 100))) / 100n).toString();
        }
      }
      return {
        playerId: b.playerId,
        username: b.username,
        mode: 'cc',
        betCC: b.betCC.toString(),
        autoCashout: b.targetMult,
        cashedOutAt,
        payoutCC,
      };
    });
  }, [roundId, liveMultiplier, phase, crashPoint]);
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

/** Kullanıcı USD inputu ("1.50") → cent bigint (150n). */
function parseUsdInput(s: string): bigint | null {
  const t = s.trim().replace(/,/g, '').replace(/^\$/, '');
  if (t === '') return null;
  if (!/^\d+(?:\.\d{0,2})?$/.test(t)) return null;
  const [whole, frac = ''] = t.split('.');
  const fracPadded = (frac + '00').slice(0, 2);
  try {
    const v = BigInt(whole ?? '0') * 100n + BigInt(fracPadded);
    return v >= 0n ? v : null;
  } catch {
    return null;
  }
}

function parseMultiplier(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const v = parseFloat(t);
  if (!Number.isFinite(v) || v < 1.01) return null;
  return Math.floor(v * 100) / 100;
}
