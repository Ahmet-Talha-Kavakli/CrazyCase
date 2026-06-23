'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import type { RouletteColor } from '@crazycase/game-roulette';
import { useWallet } from '@/lib/store';
import { formatUsd } from '@/lib/format';
import { getOrCreateRouletteIdentity, type RouletteIdentity } from '@/lib/roulette-identity';
import {
  sfxClick, sfxPlace, sfxWin, sfxLoss, sfxCountdown,
  setMuted, unlockAudio,
} from '@/lib/roulette-audio';
import { crashWin, crashLoss, crashInfo, crashWarn } from '../crash/crash-toast';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { RouletteWheel } from './roulette-wheel';
import { BetPanel, type BetMode, type ColorSlot } from './bet-panel';
import type { LiveBettor, LiveBettorBet } from './live-bettors';
import { HistoryStrip, type HistoryItem } from './history-strip';
import type { Phase } from '@/lib/roulette-room';

interface ServerBet {
  color: RouletteColor;
  betCC: string;
  payoutCC: string;
  mode: 'cc' | 'skin';
  skinCount: number;
  wonSkin: {
    id: string;
    inventoryId: string;
    name: string;
    imageUrl: string;
    rarity: string;
    priceCC: string;
  } | null;
}

interface ServerBettor {
  playerId: string;
  username: string;
  bets: ServerBet[];
  totalBetCC: string;
  totalPayoutCC: string;
}

interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: ServerBettor[];
  winningSlot: number | null;
  winningColor: RouletteColor | null;
  revealedServerSeed: string | null;
  history: { roundId: number; winningSlot: number; winningColor: RouletteColor }[];
  timings: { bettingMs: number; spinningMs: number; resolvedMs: number };
  potByColor: { red: string; black: string; green: string };
}

const POLL_INTERVAL_MS = 250;
const COLORS: readonly RouletteColor[] = ['red', 'green', 'black'] as const;
const BIG_WIN_THRESHOLD_CC = 1_000n;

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

// --- Bots (demo) -----------------------------------------------------------
const BOT_NAMES = [
  'mertcan', 'kekomercan', 'paydos_42', 'emirhan_ttv', 'burakcg', 'selen.csgo',
  'tunaC4', 'zeynep_x', 'baris1903', 'cemo_clutch', 'ay$e', 'huseyin_no_scope',
  'ahmet33', 'derya.gg', 'volkan_aim', 'feyza_kr',
];

function generateBots(roundId: number, phase: Phase, winningColor: RouletteColor | null): LiveBettor[] {
  const rand = mulberry32(roundId);
  const count = 6 + Math.floor(rand() * 7);
  const usedNames = new Set<string>();
  const out: LiveBettor[] = [];
  for (let i = 0; i < count; i++) {
    let nameIdx = Math.floor(rand() * BOT_NAMES.length);
    let attempts = 0;
    while (usedNames.has(BOT_NAMES[nameIdx]!) && attempts < BOT_NAMES.length) {
      nameIdx = (nameIdx + 1) % BOT_NAMES.length;
      attempts++;
    }
    const name = BOT_NAMES[nameIdx]!;
    usedNames.add(name);

    // Her bot 1-2 renge bahis koysun
    const numBets = 1 + Math.floor(rand() * 2);
    const usedColors = new Set<RouletteColor>();
    const bets: LiveBettor['bets'] = [];
    let totalBet = 0n;
    let totalPay = 0n;
    for (let b = 0; b < numBets; b++) {
      const colorIdx = Math.floor(rand() * 3);
      const color = COLORS[colorIdx]!;
      if (usedColors.has(color)) continue;
      usedColors.add(color);
      const isSkin = rand() < 0.20;
      const skinCount = isSkin ? 1 + Math.floor(rand() * 3) : 0;
      const stake = BigInt([100, 300, 500, 1_000, 2_500, 5_000, 12_000][Math.floor(rand() * 7)]!);
      let pay = 0n;
      if ((phase === 'spinning' || phase === 'resolved') && color === winningColor) {
        const mult = color === 'green' ? 14n : 2n;
        pay = stake * mult;
      }
      bets.push({
        color,
        betCC: stake.toString(),
        payoutCC: pay.toString(),
        mode: isSkin ? 'skin' : 'cc',
        skinCount,
      });
      totalBet += stake;
      totalPay += pay;
    }
    if (bets.length === 0) continue;
    out.push({
      playerId: `bot-${roundId}-${i}`,
      username: name,
      bets,
      totalBetCC: totalBet.toString(),
      totalPayoutCC: totalPay.toString(),
      level: 1 + Math.floor(rand() * 60),
    });
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function defaultColorSlot(color: RouletteColor): ColorSlot {
  return {
    color,
    activeBetCC: 0n,
    pendingBet: false,
    payoutCC: 0n,
    won: false,
  };
}

export function RouletteRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);

  const [identity, setIdentity] = useState<RouletteIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [mode, setMode] = useState<BetMode>('cc');
  const [betInput, setBetInput] = useState('1.00');
  const [slots, setSlots] = useState<Record<RouletteColor, ColorSlot>>({
    red: defaultColorSlot('red'),
    green: defaultColorSlot('green'),
    black: defaultColorSlot('black'),
  });
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);
  const [ping, setPing] = useState<number | undefined>(undefined);

  const lastSettledRoundId = useRef<number | null>(null);
  const lastSyncedRoundId = useRef<number | null>(null);
  const lastSeenPhaseRef = useRef<Phase | null>(null);
  const lastCountdownSecRef = useRef<number>(-1);
  const announcedBigWins = useRef<Set<string>>(new Set());
  const fxRef = useRef<CrashFXHandle | null>(null);
  const wheelContainerRef = useRef<HTMLDivElement | null>(null);

  // Bootstrap
  useEffect(() => {
    initialiseIfNeeded();
    // Ses default açık — mute butonu yok
    setMuted(false);
  }, [initialiseIfNeeded]);

  useEffect(() => {
    setIdentity(getOrCreateRouletteIdentity());
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Poll
  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      const t0 = performance.now();
      try {
        const response = await fetch('/api/games/roulette/state', { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as Snapshot;
        if (cancelled) return;
        setSnap(data);
        setPing(Math.round(performance.now() - t0));
      } catch {
        // transient
      }
    };
    void fetchState();
    const id = setInterval(fetchState, POLL_INTERVAL_MS);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // My bets from server
  const myBetsByColor = useMemo(() => {
    const out = new Map<RouletteColor, ServerBet>();
    if (snap === null || identity === null) return out;
    const me = snap.bettors.find((b) => b.playerId === identity.playerId);
    if (me === undefined) return out;
    for (const b of me.bets) out.set(b.color, b);
    return out;
  }, [snap, identity]);

  // Sync slots from server
  useEffect(() => {
    if (snap === null) return;
    const roundChanged = lastSyncedRoundId.current !== snap.roundId;
    lastSyncedRoundId.current = snap.roundId;

    setSlots((prev) => {
      const next: Record<RouletteColor, ColorSlot> = { ...prev };
      for (const c of COLORS) {
        const sb = myBetsByColor.get(c);
        if (sb !== undefined) {
          // Server bet'i var — slot ile sync et
          next[c] = {
            ...next[c],
            activeBetCC: BigInt(sb.betCC),
            payoutCC: BigInt(sb.payoutCC),
            won: snap.winningColor === c && BigInt(sb.payoutCC) > 0n,
            pendingBet: false,
          };
        } else if (roundChanged) {
          // Yeni round başladı, server'da bu renge bahis yok → tam reset
          next[c] = {
            ...next[c],
            activeBetCC: 0n,
            payoutCC: 0n,
            won: false,
            pendingBet: false,
          };
        } else if (next[c].activeBetCC > 0n) {
          // Aynı round, server'da bizim eski bahsi göremiyor (race condition?).
          // Bizim bet POST'umuz cancel olduysa state temizlenmeli — ama pending değilse
          // ve hala activeBetCC > 0n ise rollback yapma (server snap güncellenmemiş olabilir).
          // Sadece bilgi: değişme bırak, sonraki snap'ta görülecek.
        }
      }
      return next;
    });
  }, [snap, myBetsByColor]);

  // Phase transitions
  useEffect(() => {
    if (snap === null) return;
    const prev = lastSeenPhaseRef.current;
    if (prev === snap.phase) return;
    lastSeenPhaseRef.current = snap.phase;
    if (prev === null) return;

    if (snap.phase === 'spinning') {
      // Wheel kendi sfxSpinStart'ı tetikliyor (RouletteWheel içinde)
    }
    if (snap.phase === 'resolved') {
      // FX + settlement effect aşağıda
    }
  }, [snap?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown ses (son 3 saniye betting)
  useEffect(() => {
    if (snap === null || snap.phase !== 'betting') {
      lastCountdownSecRef.current = -1;
      return;
    }
    const id = setInterval(() => {
      const bettingMs = snap.timings.bettingMs;
      const remaining = bettingMs - (Date.now() - snap.phaseStartedAt);
      const sec = Math.ceil(remaining / 1000);
      if (sec > 0 && sec <= 3 && sec !== lastCountdownSecRef.current) {
        lastCountdownSecRef.current = sec;
        sfxCountdown();
      }
    }, 120);
    return () => clearInterval(id);
  }, [snap?.phase, snap?.phaseStartedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Settlement — resolved'da
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'resolved') return;
    // Aynı round zaten settle edildiyse skip
    if (lastSettledRoundId.current !== null && lastSettledRoundId.current >= snap.roundId) return;
    // Skin-mode wins resolve async on the server (creditRandomSkinForPayout
    // INSERT into user_inventory). Wait until every skin-mode winning bet has
    // its `wonSkin` populated in the snapshot — otherwise the client misses
    // the inventory credit and only ever fires once per round.
    const pendingSkinWin = Array.from(myBetsByColor.values()).some(
      (b) => b.mode === 'skin' && BigInt(b.payoutCC) > 0n && b.wonSkin === null,
    );
    if (pendingSkinWin) return;
    lastSettledRoundId.current = snap.roundId;
    announcedBigWins.current = new Set();

    let totalStake = 0n;
    let totalPayout = 0n;
    const myBets = Array.from(myBetsByColor.values());
    for (const b of myBets) {
      totalStake += BigInt(b.betCC);
      totalPayout += BigInt(b.payoutCC);
      if (BigInt(b.payoutCC) > 0n) {
        if (b.mode === 'cc') {
          credit(BigInt(b.payoutCC));
        } else if (b.mode === 'skin' && b.wonSkin !== null) {
          // Skin mode win: server already inserted the prize skin into DB;
          // mirror it into the local inventory.
          addInventoryItem({
            instanceId: b.wonSkin.inventoryId,
            skin: {
              id: b.wonSkin.id,
              weapon: b.wonSkin.name.split(' | ')[0] ?? '',
              name: b.wonSkin.name.split(' | ')[1]?.split(' (')[0] ?? b.wonSkin.name,
              rarity: mapPoolRarity(b.wonSkin.rarity),
              exterior: 'FT',
              priceCC: BigInt(b.wonSkin.priceCC),
              imageUrl: b.wonSkin.imageUrl,
            },
            acquiredAt: Date.now(),
            source: 'trade',
          });
        }
      }
      recordWalletHistory({
        roundId: `roulette-${snap.roundId}-${b.color}`,
        gameType: 'roulette',
        caseName: 'Roulette',
        wonSkinName: b.color === snap.winningColor
          ? `${snap.winningColor!.toUpperCase()} kazandı`
          : `${snap.winningColor!.toUpperCase()} · ${b.color} kaybı`,
        wonSkinRarity: BigInt(b.payoutCC) > 0n ? 'covert' : 'classified',
        wonSkinPriceCC: b.payoutCC,
        costCC: b.betCC,
        serverSeedHash: snap.serverSeedHash,
        clientSeed: `round-${snap.roundId}`,
        nonce: snap.nonce,
        rngRaw: '',
        endedAt: Date.now(),
      });
    }

    if (totalStake > 0n) {
      const net = totalPayout - totalStake;
      if (net > 0n) {
        const mult = snap.winningColor === 'green' ? 14 : 2;
        sfxWin(mult);
        fxRef.current?.flashWin();
        fxRef.current?.shakeScreen('soft');
        const c = wheelContainerRef.current;
        if (c !== null) {
          const rect = c.getBoundingClientRect();
          fxRef.current?.fireConfetti({
            x: rect.width * 0.5,
            y: rect.height * 0.5,
            intensity: Math.min(2, 0.8 + mult * 0.15),
          });
          fxRef.current?.floatDelta({
            text: `+${formatUsd(net)}`,
            x: rect.width * 0.5,
            y: rect.height * 0.3,
            color: '#22a06b',
          });
        }
        crashWin(`${snap.winningColor!.toUpperCase()} ${mult}× · +${formatUsd(net)}`, { duration: 3000 });
      } else {
        sfxLoss();
        fxRef.current?.flashCrash();
        fxRef.current?.shakeScreen('soft');
        crashLoss(`${snap.winningColor!.toUpperCase()} geldi · −${formatUsd(totalStake)}`);
      }
    }

    // Skin seçimini temizle (round bitti)
    setSelectedSkinIds([]);
  }, [snap, identity, credit, recordWalletHistory, myBetsByColor, addInventoryItem]);

  // Big win toast for other bettors
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'resolved') return;
    if (snap.winningColor === null) return;
    for (const b of snap.bettors) {
      if (b.playerId === identity.playerId) continue;
      const key = `${snap.roundId}-${b.playerId}`;
      if (announcedBigWins.current.has(key)) continue;
      const net = BigInt(b.totalPayoutCC) - BigInt(b.totalBetCC);
      if (net < BIG_WIN_THRESHOLD_CC) continue;
      announcedBigWins.current.add(key);
      crashInfo(`${b.username} · +${formatUsd(net)}`);
    }
  }, [snap, identity]);

  const balance = BigInt(balanceCC);
  const phase: Phase = snap?.phase ?? 'betting';
  const winningColor = snap?.winningColor ?? null;
  const winningSlot = snap?.winningSlot ?? null;

  // Bots + real
  const allBettors = useMemo<LiveBettor[]>(() => {
    if (snap === null) return [];
    const realBettors: LiveBettor[] = snap.bettors.map((b) => ({
      playerId: b.playerId,
      username: b.username,
      bets: b.bets,
      totalBetCC: b.totalBetCC,
      totalPayoutCC: b.totalPayoutCC,
    }));
    const bots = generateBots(snap.roundId, snap.phase, snap.winningColor);
    return [...realBettors, ...bots];
  }, [snap]);

  const potByColor = useMemo<Record<RouletteColor, bigint>>(() => {
    const out = {
      red: snap !== null ? BigInt(snap.potByColor.red) : 0n,
      green: snap !== null ? BigInt(snap.potByColor.green) : 0n,
      black: snap !== null ? BigInt(snap.potByColor.black) : 0n,
    };
    // Bot pot'ları da ekle (sadece görsel istatistik için)
    for (const b of allBettors) {
      if (!b.playerId.startsWith('bot-')) continue;
      for (const bet of b.bets) {
        out[bet.color] += BigInt(bet.betCC);
      }
    }
    return out;
  }, [snap, allBettors]);

  const totalPotCC = potByColor.red + potByColor.green + potByColor.black;

  const historyItems: HistoryItem[] = useMemo(() => {
    if (snap === null) return [];
    return snap.history.map((h) => ({
      roundId: h.roundId,
      winningSlot: h.winningSlot,
      winningColor: h.winningColor,
    }));
  }, [snap]);

  // Skin selection
  const selectedSkinValueCC = useMemo(() => {
    const ids = new Set(selectedSkinIds);
    return inventory
      .filter((it) => ids.has(it.instanceId))
      .reduce((sum, it) => sum + it.skin.priceCC, 0n);
  }, [inventory, selectedSkinIds]);

  const setSlotPending = useCallback((color: RouletteColor, pending: boolean) => {
    setSlots((prev) => ({ ...prev, [color]: { ...prev[color], pendingBet: pending } }));
  }, []);

  const placeBet = useCallback(async (color: RouletteColor) => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'betting') {
      crashWarn('Bahis penceresi kapalı');
      return;
    }
    // Round bittikten sonra placeBet butonu hala render edilmiş olabilir.
    // Bu round phase=betting değilse erken çık.
    const remainingMs = snap.timings.bettingMs - (Date.now() - snap.phaseStartedAt);
    if (remainingMs < 250) {
      // Son 250ms — server zaten spinning'e geçmiş olabilir; sadece minik bir grace var.
      crashWarn('Bahis penceresi kapanıyor — sonraki round');
      return;
    }

    // Önce validate — sonra optimistic update
    const isSkinMode = mode === 'skin';
    // Skin mode: tek kaynak skin pattern. İlk seçili instanceId'yi stake olarak gönder.
    const sourceInventoryId = isSkinMode ? (selectedSkinIds[0] ?? null) : null;
    const sourceSkinValueCC = isSkinMode && sourceInventoryId !== null
      ? (inventory.find((it) => it.instanceId === sourceInventoryId)?.skin.priceCC ?? 0n)
      : 0n;
    const bet = isSkinMode ? sourceSkinValueCC : (parseUsdInput(betInput) ?? 0n);

    if (bet < 10n) { crashWarn('Minimum bahis $0.10'); return; }
    if (!isSkinMode && bet > balance) { crashLoss('Bakiye yetersiz'); return; }
    if (isSkinMode && sourceInventoryId === null) {
      crashWarn('Envanterden bir skin seç');
      return;
    }

    // Functional check + optimistic update: pending guard ve activeBetCC'yi
    // hemen set et — UI "BAHİS KONDU $0" göstermesin
    let canProceed = true;
    setSlots((prev) => {
      const slot = prev[color];
      if (slot.activeBetCC > 0n || slot.pendingBet) {
        canProceed = false;
        return prev;
      }
      return {
        ...prev,
        [color]: { ...slot, pendingBet: true, activeBetCC: bet },
      };
    });
    if (!canProceed) {
      crashWarn(`${color === 'red' ? 'Kırmızı' : color === 'green' ? 'Yeşil' : 'Siyah'} zaten bahis aldı`);
      return;
    }

    if (!isSkinMode) {
      const ok = debit(bet);
      if (!ok) {
        // Bakiyeden düşülemedi — optimistic update'i geri al
        setSlots((prev) => ({
          ...prev,
          [color]: { ...prev[color], pendingBet: false, activeBetCC: 0n },
        }));
        crashLoss('Bakiyeden düşülemedi'); return;
      }
    }

    sfxPlace();

    try {
      const body = isSkinMode
        ? {
            color, mode: 'skin' as const, sourceInventoryId: sourceInventoryId!,
            clientPlayerId: identity.playerId, clientUsername: identity.username,
          }
        : {
            color, mode: 'cc' as const, betCC: bet.toString(),
            clientPlayerId: identity.playerId, clientUsername: identity.username,
          };
      const response = await fetch('/api/games/roulette/bet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Bahis reddedildi (${response.status})`);
      }
      // Skin mode: server already DELETEd the source inventory row. Drop it
      // locally so the sidebar updates immediately.
      if (isSkinMode && sourceInventoryId !== null) {
        setInventory(inventory.filter((it) => it.instanceId !== sourceInventoryId));
        setSelectedSkinIds([]);
      }
      void fetch('/api/games/roulette/state', { cache: 'no-store' })
        .then((r) => r.ok ? r.json() : null)
        .then((d) => { if (d) setSnap(d); })
        .catch(() => {});
    } catch (err) {
      if (!isSkinMode) credit(bet);
      // Optimistic update'i tamamen geri al
      setSlots((prev) => ({
        ...prev,
        [color]: { ...prev[color], pendingBet: false, activeBetCC: 0n },
      }));
      crashLoss(err instanceof Error ? err.message : 'Bahis koyulamadı');
    }
  }, [snap, identity, slots, mode, balance, debit, credit, selectedSkinValueCC, selectedSkinIds, betInput, setSlotPending, inventory, setInventory]);

  const anyBetActive = COLORS.some((c) => slots[c].activeBetCC > 0n || slots[c].pendingBet);

  // Renk başına bahisçi listesi — BetPanel'de her color button'un altına gösterilecek
  const bettorsByColor = useMemo<Record<RouletteColor, { bettor: LiveBettor; bet: LiveBettorBet }[]>>(() => {
    const out: Record<RouletteColor, { bettor: LiveBettor; bet: LiveBettorBet }[]> = {
      red: [], green: [], black: [],
    };
    for (const b of allBettors) {
      for (const cb of b.bets) {
        out[cb.color].push({ bettor: b, bet: cb });
      }
    }
    const myId = identity?.playerId ?? null;
    for (const c of COLORS) {
      out[c].sort((a, b) => {
        const aMe = a.bettor.playerId === myId ? 1 : 0;
        const bMe = b.bettor.playerId === myId ? 1 : 0;
        if (aMe !== bMe) return bMe - aMe;
        return BigInt(b.bet.betCC) > BigInt(a.bet.betCC) ? 1 : -1;
      });
    }
    return out;
  }, [allBettors, identity]);

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        // Skin mode: don't lock the sidebar after the first bet — the player
        // may want to back a different colour on the same wheel spin, which
        // requires picking a fresh source skin.
        disabled: mode !== 'skin' || phase !== 'betting',
      }}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-[14px] p-[8px_24px_28px]">
        <section
          className="relative flex min-h-[180px] items-end overflow-hidden rounded-2xl border px-6 py-5 sm:px-7"
          style={{
            borderColor: 'rgba(255,255,255,0.06)',
            background: '#13161c',
          }}
        >
          <Image
            src="/scenes/roulette-hero.jpg"
            alt=""
            aria-hidden
            fill
            priority
            sizes="(max-width: 1280px) 100vw, 1180px"
            className="object-cover"
            style={{ opacity: 0.55, objectPosition: 'right center' }}
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(11,13,18,0.96) 0%, rgba(11,13,18,0.82) 35%, rgba(11,13,18,0.45) 65%, rgba(11,13,18,0.2) 100%)',
            }}
          />
          <div className="relative z-[1] flex flex-col gap-2">
            <div
              className="inline-flex w-fit items-center gap-2 rounded-full border px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest"
              style={{
                borderColor: 'rgba(244,63,94,0.45)',
                color: '#fb7185',
                background: 'rgba(244,63,94,0.10)',
              }}
            >
              R · B · ⭐ · 14× ödül
            </div>
            <h1
              className="uppercase leading-none"
              style={{
                fontFamily: 'var(--font-display), system-ui, sans-serif',
                fontSize: 56,
                fontWeight: 700,
                letterSpacing: '0.01em',
                color: 'rgba(255,255,255,0.96)',
                margin: 0,
              }}
            >
              Roulette
            </h1>
            <p className="max-w-[480px] text-[13px]" style={{ color: 'rgba(255,255,255,0.65)' }}>
              Renk seç, çark dönsün. Kırmızı/Siyah 2×, yıldız 14×. Provably Fair.
            </p>
          </div>
        </section>
        <HistoryStrip rounds={historyItems} />

        <div ref={wheelContainerRef} className="relative">
          <RouletteWheel
            phase={phase}
            winningSlot={winningSlot}
            phaseStartedAt={snap?.phaseStartedAt ?? Date.now()}
            spinningDurationMs={snap?.timings.spinningMs ?? 8000}
            bettingDurationMs={snap?.timings.bettingMs ?? 10000}
            resolvedDurationMs={snap?.timings.resolvedMs ?? 3000}
            ping={ping}
            highlightColor={null}
          />
          <CrashFX containerRef={wheelContainerRef} handleRef={fxRef} />
        </div>

        <BetPanel
          phase={phase}
          winningColor={winningColor}
          balance={balance}
          mode={mode}
          onModeChange={(m) => { sfxClick(); setMode(m); }}
          betInput={betInput}
          onBetInputChange={setBetInput}
          selectedSkinCount={selectedSkinIds.length}
          selectedSkinValueCC={selectedSkinValueCC}
          onClearSkinSelection={() => setSelectedSkinIds([])}
          slots={slots}
          onPlaceBet={placeBet}
          sessionReady={snap !== null && identity !== null}
          bettorsByColor={bettorsByColor}
          myPlayerId={identity?.playerId ?? null}
          totalPotCC={totalPotCC}
          totalBettorsCount={allBettors.length}
          isRoundActive={phase !== 'resolved'}
        />
      </div>
    </InventorySelectionProvider>
  );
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
