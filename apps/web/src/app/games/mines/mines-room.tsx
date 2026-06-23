'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MINES_DEFAULT_GRID_SIZE,
  MINES_DEFAULT_MINES,
  floorMultiplier,
  maxMinesFor,
  minesMultiplier,
  tileCount,
  type MinesGridSize,
} from '@crazycase/game-mines';
import { useWallet } from '@/lib/store';
import { useMinesStats } from '@/lib/mines-stats';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { formatUsd } from '@/lib/format';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { MinesGrid } from './mines-grid';
import type { TileVisual } from './mines-tile';
import { MinesBetPanel, type BetMode, type PanelPhase } from './bet-panel';
import { MinesHistoryStrip, type MinesHistoryItem } from './history-strip';
import { getOrCreateMinesIdentity, type MinesIdentity } from './mines-identity';
import { playSound, setMuted } from './mines-audio';
import './mines.css';

const BIG_WIN_MULTIPLIER = 5;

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

interface ActiveRound {
  roundId: string;
  gridSize: MinesGridSize;
  mineCount: number;
  betCC: bigint;
  mode: BetMode;
  revealed: number[];
  visuals: TileVisual[];
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  busted: boolean;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  mines: number[] | null;
  startedAt: number;
  endedAt: number | null;
  cashedOut: boolean;
  finalMultiplier: number;
  payoutCC: bigint;
  revealedServerSeed: string | null;
  rngRaw: string | null;
}

function emptyVisuals(gridSize: MinesGridSize): TileVisual[] {
  return Array.from({ length: tileCount(gridSize) }, () => 'closed');
}

export function MinesRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const balance = useMemo(() => {
    try {
      return BigInt(balanceCC);
    } catch {
      return 0n;
    }
  }, [balanceCC]);

  const [identity, setIdentity] = useState<MinesIdentity | null>(null);
  useEffect(() => {
    setIdentity(getOrCreateMinesIdentity());
    initialiseIfNeeded?.();
  }, [initialiseIfNeeded]);

  const recordStat = useMinesStats((s) => s.recordRound);
  const localStats = useMinesStats((s) => s.rounds);

  const [, setServerSeedHash] = useState<string | null>(null);
  const [, setNonce] = useState<number>(0);

  const [round, setRound] = useState<ActiveRound | null>(null);
  const [phase, setPhase] = useState<PanelPhase>('idle');
  const [betInput, setBetInput] = useState<string>('1.00');
  const [mode, setMode] = useState<BetMode>('cc');
  const [gridSize, setGridSizeState] = useState<MinesGridSize>(MINES_DEFAULT_GRID_SIZE);
  const [mineCount, setMineCount] = useState<number>(MINES_DEFAULT_MINES);
  const [muted] = useState<boolean>(false);
  const [recent, setRecent] = useState<MinesHistoryItem[]>([]);
  const [shake, setShake] = useState<boolean>(false);

  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);
  const selectedSkinValueCC = useMemo<bigint>(() => {
    const ids = new Set(selectedSkinIds);
    return inventory
      .filter((it) => ids.has(it.instanceId))
      .reduce<bigint>((sum, it) => sum + it.skin.priceCC, 0n);
  }, [selectedSkinIds, inventory]);
  const onClearSkins = useCallback(() => setSelectedSkinIds([]), []);

  const fxRef = useRef<CrashFXHandle | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  // Adjust mineCount whenever gridSize changes so it never exceeds the max.
  const handleChangeGridSize = useCallback((s: MinesGridSize) => {
    setGridSizeState(s);
    setMineCount((mc) => Math.min(mc, maxMinesFor(s)));
  }, []);

  // ---- Session init ------------------------------------------------------
  useEffect(() => {
    if (identity === null) return;
    let cancelled = false;
    void (async () => {
      try {
        // First check if there's a stale active round — if so, rotate the
        // session so we start fresh. Server keeps unfinished rounds across
        // page reloads, but the UI has no way to restore mid-round state, so
        // it would deadlock on the next start.
        const probe = await fetch('/api/games/mines/session/init', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            clientPlayerId: identity.playerId,
            clientUsername: identity.username,
          }),
        });
        if (!probe.ok) return;
        const probeJson = (await probe.json()) as {
          ok: boolean;
          session?: {
            serverSeedHash: string;
            clientSeed: string;
            nonce: number;
            hasActiveRound: boolean;
          };
        };
        if (cancelled || !probeJson.session) return;

        let session = probeJson.session;
        if (session.hasActiveRound) {
          const rot = await fetch('/api/games/mines/session/init', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              clientPlayerId: identity.playerId,
              clientUsername: identity.username,
              rotate: true,
            }),
          });
          if (rot.ok) {
            const rj = (await rot.json()) as { session?: typeof session };
            if (rj.session) session = rj.session;
          }
        }
        setServerSeedHash(session.serverSeedHash);
        setNonce(session.nonce);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [identity]);

  const refreshRecent = useCallback(async () => {
    if (identity === null) return;
    try {
      const url = `/api/games/mines/recent?limit=20&clientPlayerId=${encodeURIComponent(identity.playerId)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        rounds?: Array<{
          roundId: string;
          multiplier: number;
          mineCount: number;
          busted: boolean;
        }>;
      };
      if (Array.isArray(json.rounds)) {
        setRecent(
          json.rounds.map((r) => ({
            roundId: r.roundId,
            multiplier: r.multiplier,
            busted: r.busted,
            mineCount: r.mineCount,
          })),
        );
      }
    } catch {
      /* ignore */
    }
  }, [identity]);

  useEffect(() => {
    void refreshRecent();
  }, [refreshRecent]);

  useEffect(() => {
    setMuted(muted);
  }, [muted]);

  const buildVisuals = useCallback(
    (gs: MinesGridSize, revealed: number[], mines: number[] | null): TileVisual[] => {
      const T = tileCount(gs);
      const v: TileVisual[] = Array.from({ length: T }, () => 'closed');
      const revealedSet = new Set(revealed);
      const mineSet = new Set(mines ?? []);
      const lastRevealed: number =
        revealed.length > 0 ? (revealed[revealed.length - 1] ?? -1) : -1;
      const busted = mines !== null && mineSet.has(lastRevealed);
      for (let i = 0; i < T; i++) {
        if (revealedSet.has(i)) {
          if (mineSet.has(i)) {
            v[i] = 'mine-hit';
          } else {
            v[i] = i === lastRevealed && !busted ? 'safe-fresh' : 'safe';
          }
        } else if (mines !== null && mineSet.has(i)) {
          v[i] = 'mine-hidden';
        } else if (mines !== null) {
          v[i] = 'safe-unrevealed';
        } else {
          v[i] = 'closed';
        }
      }
      return v;
    },
    [],
  );

  // ---- Start -------------------------------------------------------------
  const handleStart = useCallback(async () => {
    if (identity === null) return;
    // Settle ekranında da yeni round başlatılabilsin (kullanıcı sabırsız).
    if (phase !== 'idle' && phase !== 'settled-win' && phase !== 'settled-bust') return;

    const betCC = mode === 'skin' ? selectedSkinValueCC : (parseUsdInput(betInput) ?? 0n);
    const sourceInventoryId = mode === 'skin' ? (selectedSkinIds[0] ?? null) : null;

    if (mode === 'cc') {
      if (betCC < 10n) return;
      if (betCC > balance) return;
      if (!debit(betCC)) return;
    } else if (sourceInventoryId === null) {
      return;
    }

    setPhase('placing');
    playSound('tile-press');

    try {
      const res = await fetch('/api/games/mines/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode,
          betCC: mode === 'cc' ? betCC.toString() : undefined,
          sourceInventoryId: mode === 'skin' ? sourceInventoryId : undefined,
          gridSize,
          mineCount,
          clientPlayerId: identity.playerId,
          clientUsername: identity.username,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? 'Round başlatılamadı');
      }
      const json = (await res.json()) as {
        ok: boolean;
        round: {
          roundId: string;
          gridSize: MinesGridSize;
          mineCount: number;
          mode: BetMode;
          betCC: string;
          nonce: number;
          serverSeedHash: string;
          clientSeed: string;
          currentMultiplier: number;
          nextMultiplier: number;
          maxMultiplier: number;
        };
      };
      const r = json.round;
      const stake = BigInt(r.betCC);

      // Skin mode: the server already DELETEd the source inventory row.
      // Drop it from the local store so the sidebar updates immediately.
      if (mode === 'skin' && sourceInventoryId !== null) {
        setInventory(inventory.filter((it) => it.instanceId !== sourceInventoryId));
        setSelectedSkinIds([]);
      }

      setRound({
        roundId: r.roundId,
        gridSize: r.gridSize,
        mineCount: r.mineCount,
        betCC: stake,
        mode: r.mode,
        revealed: [],
        visuals: emptyVisuals(r.gridSize),
        currentMultiplier: r.currentMultiplier,
        nextMultiplier: r.nextMultiplier,
        maxMultiplier: r.maxMultiplier,
        busted: false,
        serverSeedHash: r.serverSeedHash,
        clientSeed: r.clientSeed,
        nonce: r.nonce,
        mines: null,
        startedAt: Date.now(),
        endedAt: null,
        cashedOut: false,
        finalMultiplier: 0,
        payoutCC: 0n,
        revealedServerSeed: null,
        rngRaw: null,
      });
      setServerSeedHash(r.serverSeedHash);
      setNonce(r.nonce);
      setPhase('running');
      playSound('round-start');
    } catch (err) {
      if (mode === 'cc' && betCC > 0n) credit(betCC);
      setPhase('idle');
      console.warn('[mines] start failed', err);
    }
  }, [identity, phase, mode, betInput, balance, debit, credit, gridSize, mineCount, selectedSkinIds, selectedSkinValueCC, inventory, setInventory]);

  // ---- Settled dismiss ---------------------------------------------------
  // Sonuç ekranı (settled-win / settled-bust) 2.5sn duruyor. Kullanıcı
  // beklemek istemezse: tile'a tıkla, ESC, veya bet panel'deki "Oyna" → dismiss.
  const dismissSettled = useCallback(() => {
    setPhase((p) => (p === 'settled-win' || p === 'settled-bust' ? 'idle' : p));
    setRound(null);
  }, []);

  useEffect(() => {
    if (phase !== 'settled-win' && phase !== 'settled-bust') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissSettled();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, dismissSettled]);

  // ---- Reveal ------------------------------------------------------------
  const handleReveal = useCallback(
    async (tileIndex: number) => {
      if (identity === null || round === null) return;
      if (phase !== 'running') return;
      if (round.revealed.includes(tileIndex)) return;

      playSound('tile-press');

      try {
        const res = await fetch('/api/games/mines/round/reveal', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            roundId: round.roundId,
            tileIndex,
            clientPlayerId: identity.playerId,
          }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(json.error ?? 'Reveal başarısız');
        }
        const json = (await res.json()) as {
          ok: boolean;
          reveal: {
            tileIndex: number;
            isMine: boolean;
            busted: boolean;
            revealed: number[];
            safeReveals: number;
            currentMultiplier: number;
            nextMultiplier: number | null;
            maxMultiplier: number;
            potentialPayoutCC: string;
            mines: number[] | null;
            serverSeed: string | null;
            clientSeed: string | null;
            rngRaw: string | null;
            nonce: number | null;
            autoCashout: {
              payoutCC: string;
              multiplier: number;
              safeReveals: number;
              gridSize: MinesGridSize;
              mineCount: number;
              mines: number[];
              revealed: number[];
              wonSkin: {
                id: string;
                inventoryId: string;
                name: string;
                imageUrl: string;
                rarity: string;
                priceCC: string;
              } | null;
              serverSeed: string;
              serverSeedHash: string;
              clientSeed: string;
              rngRaw: string;
              nonce: number;
              newServerSeedHash: string;
              newClientSeed: string;
              newNonce: number;
            } | null;
          };
        };
        const r = json.reveal;

        setRound((prev) => {
          if (prev === null) return prev;
          return {
            ...prev,
            revealed: r.revealed,
            currentMultiplier: r.currentMultiplier,
            nextMultiplier: r.nextMultiplier,
            maxMultiplier: r.maxMultiplier,
            busted: r.busted,
            mines: r.mines,
            visuals: buildVisuals(prev.gridSize, r.revealed, r.mines),
            endedAt: r.busted ? Date.now() : prev.endedAt,
            revealedServerSeed: r.serverSeed ?? prev.revealedServerSeed,
            rngRaw: r.rngRaw ?? prev.rngRaw,
          };
        });

        if (r.busted) {
          playSound('bomb');
          fxRef.current?.flashCrash();
          fxRef.current?.shakeScreen('hard');
          setShake(true);
          window.setTimeout(() => setShake(false), 600);

          setPhase('settled-bust');
          if (round !== null) {
            recordStat({
              roundId: round.roundId,
              betCC: round.betCC.toString(),
              payoutCC: '0',
              multiplier: 0,
              mineCount: round.mineCount,
              safeReveals: r.safeReveals,
              busted: true,
              cashedOut: false,
              serverSeedHash: round.serverSeedHash,
              revealedServerSeed: r.serverSeed ?? '',
              clientSeed: r.clientSeed ?? round.clientSeed,
              nonce: r.nonce ?? round.nonce,
              rngRaw: r.rngRaw ?? '',
              mines: r.mines ?? [],
              revealed: r.revealed,
              endedAt: Date.now(),
            });
          }
          void refreshRecent();
          window.setTimeout(() => {
            setPhase((p) => (p === 'settled-bust' ? 'idle' : p));
            setRound((r) => (r !== null && r.busted ? null : r));
          }, 2500);
        } else {
          playSound('gem', { safeCount: r.safeReveals });
          const board = boardRef.current;
          if (board) {
            const rect = board.getBoundingClientRect();
            fxRef.current?.floatDelta({
              text: `${r.currentMultiplier.toFixed(2)}×`,
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2 - 20,
              color: r.currentMultiplier >= 2 ? '#22d3ee' : '#5eead4',
            });
          }

          // Auto-cashout: son safe tile açıldı, server otomatik kapadı.
          if (r.autoCashout !== null && round !== null) {
            const c = r.autoCashout;
            const payout = BigInt(c.payoutCC);
            if (round.mode === 'cc') credit(payout);
            if (round.mode === 'skin' && c.wonSkin !== null) {
              addInventoryItem({
                instanceId: c.wonSkin.inventoryId,
                skin: {
                  id: c.wonSkin.id,
                  weapon: c.wonSkin.name.split(' | ')[0] ?? '',
                  name: c.wonSkin.name.split(' | ')[1]?.split(' (')[0] ?? c.wonSkin.name,
                  rarity: mapPoolRarity(c.wonSkin.rarity),
                  exterior: 'FT',
                  priceCC: BigInt(c.wonSkin.priceCC),
                  imageUrl: c.wonSkin.imageUrl,
                },
                acquiredAt: Date.now(),
                source: 'trade',
              });
            }

            setRound((prev) => {
              if (prev === null) return prev;
              return {
                ...prev,
                cashedOut: true,
                finalMultiplier: c.multiplier,
                payoutCC: payout,
                mines: c.mines,
                visuals: buildVisuals(prev.gridSize, c.revealed, c.mines),
                revealedServerSeed: c.serverSeed,
                rngRaw: c.rngRaw,
                endedAt: Date.now(),
              };
            });

            playSound('cashout');
            fxRef.current?.flashWin();
            if (board) {
              const rect = board.getBoundingClientRect();
              if (c.multiplier >= BIG_WIN_MULTIPLIER) {
                playSound('big-win');
                fxRef.current?.fireConfetti({
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 3,
                  intensity: 1.4,
                });
              } else {
                fxRef.current?.fireConfetti({
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 3,
                  intensity: 0.6,
                });
              }
            }

            recordStat({
              roundId: round.roundId,
              betCC: round.betCC.toString(),
              payoutCC: payout.toString(),
              multiplier: c.multiplier,
              mineCount: c.mineCount,
              safeReveals: c.safeReveals,
              busted: false,
              cashedOut: true,
              serverSeedHash: round.serverSeedHash,
              revealedServerSeed: c.serverSeed,
              clientSeed: c.clientSeed,
              nonce: c.nonce,
              rngRaw: c.rngRaw,
              mines: c.mines,
              revealed: c.revealed,
              endedAt: Date.now(),
            });

            setServerSeedHash(c.newServerSeedHash);
            setNonce(c.newNonce);
            setPhase('settled-win');
            void refreshRecent();
            window.setTimeout(() => {
              setPhase((p) => (p === 'settled-win' ? 'idle' : p));
              setRound((rr) => (rr !== null && rr.cashedOut ? null : rr));
            }, 2500);
          }
        }
      } catch (err) {
        console.warn('[mines] reveal failed', err);
      }
    },
    [identity, round, phase, buildVisuals, recordStat, refreshRecent, credit, addInventoryItem],
  );

  // ---- Cashout -----------------------------------------------------------
  const handleCashout = useCallback(async () => {
    if (identity === null || round === null) return;
    if (phase !== 'running') return;
    if (round.revealed.length === 0) return;
    setPhase('cashing-out');

    try {
      const res = await fetch('/api/games/mines/round/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roundId: round.roundId,
          clientPlayerId: identity.playerId,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? 'Cashout başarısız');
      }
      const json = (await res.json()) as {
        ok: boolean;
        cashout: {
          payoutCC: string;
          multiplier: number;
          safeReveals: number;
          gridSize: MinesGridSize;
          mineCount: number;
          mines: number[];
          revealed: number[];
          wonSkin: {
            id: string;
            inventoryId: string;
            name: string;
            imageUrl: string;
            rarity: string;
            priceCC: string;
          } | null;
          serverSeed: string;
          serverSeedHash: string;
          clientSeed: string;
          rngRaw: string;
          nonce: number;
          newServerSeedHash: string;
          newClientSeed: string;
          newNonce: number;
        };
      };
      const c = json.cashout;
      const payout = BigInt(c.payoutCC);
      if (round.mode === 'cc') credit(payout);
      if (round.mode === 'skin' && c.wonSkin !== null) {
        addInventoryItem({
          instanceId: c.wonSkin.inventoryId,
          skin: {
            id: c.wonSkin.id,
            weapon: c.wonSkin.name.split(' | ')[0] ?? '',
            name: c.wonSkin.name.split(' | ')[1]?.split(' (')[0] ?? c.wonSkin.name,
            rarity: mapPoolRarity(c.wonSkin.rarity),
            exterior: 'FT',
            priceCC: BigInt(c.wonSkin.priceCC),
            imageUrl: c.wonSkin.imageUrl,
          },
          acquiredAt: Date.now(),
          source: 'trade',
        });
      }

      setRound((prev) => {
        if (prev === null) return prev;
        return {
          ...prev,
          cashedOut: true,
          finalMultiplier: c.multiplier,
          payoutCC: payout,
          mines: c.mines,
          visuals: buildVisuals(prev.gridSize, c.revealed, c.mines),
          revealedServerSeed: c.serverSeed,
          rngRaw: c.rngRaw,
          endedAt: Date.now(),
        };
      });

      playSound('cashout');
      fxRef.current?.flashWin();
      const board = boardRef.current;
      if (board) {
        const rect = board.getBoundingClientRect();
        if (c.multiplier >= BIG_WIN_MULTIPLIER) {
          playSound('big-win');
          fxRef.current?.fireConfetti({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 3,
            intensity: 1.4,
          });
        } else {
          fxRef.current?.fireConfetti({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 3,
            intensity: 0.6,
          });
        }
      }

      recordStat({
        roundId: round.roundId,
        betCC: round.betCC.toString(),
        payoutCC: payout.toString(),
        multiplier: c.multiplier,
        mineCount: c.mineCount,
        safeReveals: c.safeReveals,
        busted: false,
        cashedOut: true,
        serverSeedHash: round.serverSeedHash,
        revealedServerSeed: c.serverSeed,
        clientSeed: c.clientSeed,
        nonce: c.nonce,
        rngRaw: c.rngRaw,
        mines: c.mines,
        revealed: c.revealed,
        endedAt: Date.now(),
      });

      setServerSeedHash(c.newServerSeedHash);
      setNonce(c.newNonce);
      setPhase('settled-win');
      void refreshRecent();
      window.setTimeout(() => {
        setPhase((p) => (p === 'settled-win' ? 'idle' : p));
        setRound((r) => (r !== null && r.cashedOut ? null : r));
      }, 2500);
    } catch (err) {
      setPhase('running');
      console.warn('[mines] cashout failed', err);
    }
  }, [identity, round, phase, credit, buildVisuals, recordStat, refreshRecent, addInventoryItem]);

  // ---- Render ------------------------------------------------------------
  const effectiveRecent: MinesHistoryItem[] =
    recent.length > 0
      ? recent
      : localStats.slice(0, 30).map((r) => ({
          roundId: r.roundId,
          multiplier: r.multiplier,
          busted: r.busted,
          mineCount: r.mineCount,
        }));
  const activeGridSize: MinesGridSize = round?.gridSize ?? gridSize;
  const visuals = round?.visuals ?? emptyVisuals(activeGridSize);
  const interactive = phase === 'running' && round !== null && !round.busted;

  const currentMult = round?.currentMultiplier ?? 1;
  const safeReveals = round?.revealed.length ?? 0;
  const potential = round
    ? (round.betCC * BigInt(Math.round(currentMult * 100))) / 100n
    : 0n;

  const stagger = useMemo(() => {
    if (round?.mines === null || round?.busted !== true) return undefined;
    const gs = round.gridSize;
    const T = tileCount(gs);
    const last: number =
      round.revealed.length > 0 ? (round.revealed[round.revealed.length - 1] ?? -1) : -1;
    return Array.from({ length: T }, (_, i) => {
      if (i === last) return 0;
      const lx = last % gs;
      const ly = Math.floor(last / gs);
      const x = i % gs;
      const y = Math.floor(i / gs);
      const d = Math.abs(x - lx) + Math.abs(y - ly);
      return 80 + d * 60;
    });
  }, [round?.gridSize, round?.mines, round?.busted, round?.revealed]);

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        disabled: phase !== 'idle' || mode !== 'skin',
      }}
    >
    <div className="mines-page">
      <header className="mines-page__header">
        <h1>Mines</h1>
      </header>

      <div className="mines-page__body">
        <aside className="mines-page__sidebar">
          <MinesBetPanel
            mode={mode}
            onChangeMode={setMode}
            betInput={betInput}
            onChangeBetInput={setBetInput}
            balanceCC={balance}
            gridSize={gridSize}
            onChangeGridSize={handleChangeGridSize}
            mineCount={mineCount}
            onChangeMineCount={setMineCount}
            phase={phase}
            safeReveals={safeReveals}
            currentMultiplier={currentMult}
            potentialPayoutCC={potential}
            onStart={handleStart}
            onCashout={handleCashout}
            selectedSkinCount={selectedSkinIds.length}
            selectedSkinValueCC={selectedSkinValueCC}
            onClearSkins={onClearSkins}
          />
        </aside>

        <section
          className="mines-page__board"
          ref={boardRef}
          onClick={
            phase === 'settled-win' || phase === 'settled-bust'
              ? dismissSettled
              : undefined
          }
        >
          <div className="mines-board-shell">
            <div className="mines-board-stats">
              <div>
                <span className="mines-board-stats__label">Kat</span>
                <span className="mines-board-stats__row">
                  <span className="mines-board-stats__value">
                    {(round ? currentMult : 1).toFixed(2)}×
                  </span>
                  {(() => {
                    const gs = round?.gridSize ?? gridSize;
                    const mc = round?.mineCount ?? mineCount;
                    const nextSafe = (round ? round.revealed.length : 0) + 1;
                    const maxSafe = gs * gs - mc;
                    if (nextSafe > maxSafe) return null;
                    const next =
                      round?.nextMultiplier ??
                      floorMultiplier(minesMultiplier(nextSafe, mc, gs));
                    return (
                      <span className="mines-board-stats__next">
                        → {next.toFixed(2)}×
                      </span>
                    );
                  })()}
                </span>
              </div>
              <div>
                <span className="mines-board-stats__label">Kazanç</span>
                <span className="mines-board-stats__value mines-board-stats__value--accent">
                  {formatUsd(potential)}
                </span>
              </div>
            </div>

            <MinesGrid
              gridSize={activeGridSize}
              visuals={visuals}
              interactive={interactive}
              onTileClick={handleReveal}
              onTileHover={() => playSound('hover')}
              revealDelays={stagger}
              shake={shake}
            />

            <CrashFX containerRef={boardRef} handleRef={fxRef} />
          </div>

          {effectiveRecent.length > 0 ? (
            <div className="mines-recent">
              <span className="mines-recent__label">Geçmiş</span>
              <MinesHistoryStrip rounds={effectiveRecent} />
            </div>
          ) : null}
        </section>
      </div>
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
