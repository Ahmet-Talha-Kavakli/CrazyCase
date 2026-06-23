'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  TOWER_DEFAULT_DIFFICULTY,
  TOWER_DIFFICULTY_CONFIG,
  TOWER_HEIGHT,
  floorMultiplier,
  towerMultiplier,
  type TowerDifficulty,
} from '@crazycase/game-tower';
import { useWallet } from '@/lib/store';
import { useTowerStats } from '@/lib/tower-stats';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { formatUsd } from '@/lib/format';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { TowerBoard } from './tower-board';
import type { TileVisual } from './tower-tile';
import { TowerBetPanel, type BetMode, type PanelPhase } from './bet-panel';
import { TowerHistoryStrip, type TowerHistoryItem } from './history-strip';
import { getOrCreateTowerIdentity, type TowerIdentity } from './tower-identity';
import { playSound, setMuted } from './tower-audio';
import './tower.css';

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
  difficulty: TowerDifficulty;
  width: number;
  betCC: bigint;
  mode: BetMode;
  /** Player picks per row (length = number of rows attempted). */
  picks: number[];
  /** Trap column for rows the client knows about — null = unknown. */
  knownRowTraps: (number | null)[];
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  busted: boolean;
  /** Full trap layout — only set after bust/cashout. */
  traps: number[] | null;
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  startedAt: number;
  endedAt: number | null;
  cashedOut: boolean;
  finalMultiplier: number;
  payoutCC: bigint;
  revealedServerSeed: string | null;
  rngRaw: string | null;
}

function buildEmptyVisuals(height: number, width: number): TileVisual[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => 'closed'));
}

export function TowerRoom() {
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

  const [identity, setIdentity] = useState<TowerIdentity | null>(null);
  useEffect(() => {
    setIdentity(getOrCreateTowerIdentity());
    initialiseIfNeeded?.();
  }, [initialiseIfNeeded]);

  const recordStat = useTowerStats((s) => s.recordRound);
  const localStats = useTowerStats((s) => s.rounds);

  const [, setServerSeedHash] = useState<string | null>(null);
  const [, setNonce] = useState<number>(0);

  const [round, setRound] = useState<ActiveRound | null>(null);
  const [phase, setPhase] = useState<PanelPhase>('idle');
  const [betInput, setBetInput] = useState<string>('1.00');
  const [mode, setMode] = useState<BetMode>('cc');
  const [difficulty, setDifficulty] = useState<TowerDifficulty>(TOWER_DEFAULT_DIFFICULTY);
  const [muted] = useState<boolean>(false);
  const [recent, setRecent] = useState<TowerHistoryItem[]>([]);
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

  // ---- Session init -------------------------------------------------------
  useEffect(() => {
    if (identity === null) return;
    let cancelled = false;
    void (async () => {
      try {
        const probe = await fetch('/api/games/tower/session/init', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            clientPlayerId: identity.playerId,
            clientUsername: identity.username,
          }),
        });
        if (!probe.ok) return;
        const probeJson = (await probe.json()) as {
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
          const rot = await fetch('/api/games/tower/session/init', {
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
      const url = `/api/games/tower/recent?limit=20&clientPlayerId=${encodeURIComponent(identity.playerId)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        rounds?: Array<{
          roundId: string;
          multiplier: number;
          difficulty: string;
          busted: boolean;
        }>;
      };
      if (Array.isArray(json.rounds)) {
        setRecent(
          json.rounds.map((r) => ({
            roundId: r.roundId,
            multiplier: r.multiplier,
            busted: r.busted,
            difficulty: r.difficulty,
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

  // ---- Visual derivation ---------------------------------------------------
  const visuals: TileVisual[][] = useMemo(() => {
    const width = round?.width ?? TOWER_DIFFICULTY_CONFIG[difficulty].width;
    const result = buildEmptyVisuals(TOWER_HEIGHT, width);
    if (round === null) return result;
    // Walk through the rows we know about.
    for (let row = 0; row < TOWER_HEIGHT; row++) {
      const pick = round.picks[row];
      const knownTrap = round.knownRowTraps[row] ?? null;
      const isLastWalked = row === round.picks.length - 1;
      if (pick === undefined) {
        // Future row — only show as 'idle' for the next active row.
        const isActive = row === round.picks.length && !round.busted;
        for (let col = 0; col < width; col++) {
          result[row]![col] = isActive ? 'idle' : 'closed';
        }
        // If we have the full trap layout (post-settlement), reveal it.
        if (round.traps !== null) {
          const trap = round.traps[row]!;
          result[row]![trap] = 'trap';
        }
        continue;
      }
      // Row was clicked — paint pick + (post-settle) trap.
      for (let col = 0; col < width; col++) {
        if (col === pick) {
          if (round.busted && isLastWalked) {
            result[row]![col] = 'trap';
          } else {
            result[row]![col] = 'safe';
          }
        } else if (knownTrap !== null && col === knownTrap && round.busted === false) {
          // Don't show the trap column on a row the player successfully passed
          // — the safe row's trap stays hidden until settlement.
          result[row]![col] = 'closed';
        } else if (round.traps !== null && round.traps[row] === col) {
          // After settlement, reveal the trap that would have been.
          result[row]![col] = 'trap';
        } else {
          result[row]![col] = 'cleared';
        }
      }
    }
    return result;
  }, [round, difficulty]);

  const rowMultipliers: number[] = useMemo(() => {
    const diff = round?.difficulty ?? difficulty;
    return Array.from({ length: TOWER_HEIGHT }, (_, i) =>
      floorMultiplier(towerMultiplier(i + 1, diff)),
    );
  }, [round?.difficulty, difficulty]);

  const activeRow = round !== null && !round.busted && phase === 'running' ? round.picks.length : -1;
  const safeRows = round?.picks.length ?? 0;
  const currentMult = round?.currentMultiplier ?? 1;
  const potential = round
    ? (round.betCC * BigInt(Math.round(currentMult * 100))) / 100n
    : 0n;

  // ---- Actions: start -----------------------------------------------------
  const handleStart = useCallback(async () => {
    // eslint-disable-next-line no-console
    console.log('[tower] handleStart fired', {
      identity: identity?.playerId ?? null,
      phase,
      mode,
      betInput,
      balance: balance.toString(),
    });
    if (identity === null) {
      // eslint-disable-next-line no-console
      console.warn('[tower] abort: identity null');
      return;
    }
    if (phase !== 'idle') {
      // eslint-disable-next-line no-console
      console.warn('[tower] abort: phase !== idle, phase =', phase);
      return;
    }

    const betCC = mode === 'skin' ? selectedSkinValueCC : (parseUsdInput(betInput) ?? 0n);
    const sourceInventoryId = mode === 'skin' ? (selectedSkinIds[0] ?? null) : null;
    // eslint-disable-next-line no-console
    console.log('[tower] parsed betCC =', betCC.toString());

    if (mode === 'cc') {
      if (betCC < 10n) {
        // eslint-disable-next-line no-console
        console.warn('[tower] abort: betCC < 10');
        return;
      }
      if (betCC > balance) {
        // eslint-disable-next-line no-console
        console.warn('[tower] abort: betCC > balance');
        return;
      }
      if (!debit(betCC)) {
        // eslint-disable-next-line no-console
        console.warn('[tower] abort: debit failed');
        return;
      }
    } else if (sourceInventoryId === null) {
      // eslint-disable-next-line no-console
      console.warn('[tower] abort: no skin selected');
      return;
    }

    // eslint-disable-next-line no-console
    console.log('[tower] sending start request…');
    setPhase('placing');
    playSound('step');

    try {
      const res = await fetch('/api/games/tower/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode,
          betCC: mode === 'cc' ? betCC.toString() : undefined,
          sourceInventoryId: mode === 'skin' ? sourceInventoryId : undefined,
          difficulty,
          clientPlayerId: identity.playerId,
          clientUsername: identity.username,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? 'Round başlatılamadı');
      }
      const json = (await res.json()) as {
        round: {
          roundId: string;
          difficulty: TowerDifficulty;
          mode: BetMode;
          betCC: string;
          nonce: number;
          serverSeedHash: string;
          clientSeed: string;
          width: number;
          height: number;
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
        difficulty: r.difficulty,
        width: r.width,
        betCC: stake,
        mode: r.mode,
        picks: [],
        knownRowTraps: Array.from({ length: TOWER_HEIGHT }, () => null),
        currentMultiplier: r.currentMultiplier,
        nextMultiplier: r.nextMultiplier,
        maxMultiplier: r.maxMultiplier,
        busted: false,
        traps: null,
        serverSeedHash: r.serverSeedHash,
        clientSeed: r.clientSeed,
        nonce: r.nonce,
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
      console.warn('[tower] start failed', err);
    }
  }, [identity, phase, mode, betInput, balance, debit, credit, difficulty, selectedSkinIds, selectedSkinValueCC, inventory, setInventory]);

  // ---- Actions: reveal ----------------------------------------------------
  const handleReveal = useCallback(
    async (rowIndex: number, colIndex: number) => {
      if (identity === null || round === null) return;
      if (phase !== 'running') return;
      if (rowIndex !== round.picks.length) return; // must be the active row

      playSound('step');

      try {
        const res = await fetch('/api/games/tower/round/reveal', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            roundId: round.roundId,
            pickIndex: colIndex,
            clientPlayerId: identity.playerId,
          }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(json.error ?? 'Reveal başarısız');
        }
        const json = (await res.json()) as {
          reveal: {
            rowIndex: number;
            pickIndex: number;
            isTrap: boolean;
            busted: boolean;
            picks: number[];
            safeRows: number;
            currentMultiplier: number;
            nextMultiplier: number | null;
            maxMultiplier: number;
            potentialPayoutCC: string;
            rowTrap: number;
            traps: number[] | null;
            serverSeed: string | null;
            clientSeed: string | null;
            rngRaw: string | null;
            nonce: number | null;
          };
        };
        const r = json.reveal;

        setRound((prev) => {
          if (prev === null) return prev;
          const nextKnownTraps = [...prev.knownRowTraps];
          nextKnownTraps[r.rowIndex] = r.rowTrap;
          return {
            ...prev,
            picks: r.picks,
            knownRowTraps: nextKnownTraps,
            currentMultiplier: r.currentMultiplier,
            nextMultiplier: r.nextMultiplier,
            maxMultiplier: r.maxMultiplier,
            busted: r.busted,
            traps: r.traps,
            endedAt: r.busted ? Date.now() : prev.endedAt,
            revealedServerSeed: r.serverSeed ?? prev.revealedServerSeed,
            rngRaw: r.rngRaw ?? prev.rngRaw,
          };
        });

        if (r.busted) {
          playSound('trap');
          fxRef.current?.flashCrash();
          fxRef.current?.shakeScreen('hard');
          setShake(true);
          window.setTimeout(() => setShake(false), 600);
          setPhase('settled-bust');
          recordStat({
            roundId: round.roundId,
            betCC: round.betCC.toString(),
            payoutCC: '0',
            multiplier: 0,
            difficulty: round.difficulty,
            safeRows: r.safeRows,
            busted: true,
            cashedOut: false,
            endedAt: Date.now(),
          });
          void refreshRecent();
          window.setTimeout(() => {
            setPhase((p) => (p === 'settled-bust' ? 'idle' : p));
            setRound((r) => (r !== null && r.busted ? null : r));
          }, 2_500);
        } else {
          playSound('safe', { safeRows: r.safeRows });
          const board = boardRef.current;
          if (board) {
            const rect = board.getBoundingClientRect();
            fxRef.current?.floatDelta({
              text: `${r.currentMultiplier.toFixed(2)}×`,
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2 - 20,
              color: r.currentMultiplier >= 2 ? '#fbbf24' : '#fde68a',
            });
          }
          // Auto-cashout if the tower is fully climbed.
          if (r.safeRows >= TOWER_HEIGHT) {
            window.setTimeout(() => {
              void handleCashout();
            }, 250);
          }
        }
      } catch (err) {
        console.warn('[tower] reveal failed', err);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [identity, round, phase, recordStat, refreshRecent],
  );

  // ---- Actions: cashout ---------------------------------------------------
  const handleCashout = useCallback(async () => {
    if (identity === null || round === null) return;
    if (phase !== 'running') return;
    if (round.picks.length === 0) return;
    setPhase('cashing-out');

    try {
      const res = await fetch('/api/games/tower/round/cashout', {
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
        cashout: {
          payoutCC: string;
          multiplier: number;
          safeRows: number;
          difficulty: TowerDifficulty;
          traps: number[];
          picks: number[];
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
          traps: c.traps,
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
        difficulty: c.difficulty,
        safeRows: c.safeRows,
        busted: false,
        cashedOut: true,
        endedAt: Date.now(),
      });

      setServerSeedHash(c.newServerSeedHash);
      setNonce(c.newNonce);
      setPhase('settled-win');
      void refreshRecent();
      window.setTimeout(() => {
        setPhase((p) => (p === 'settled-win' ? 'idle' : p));
        setRound((r) => (r !== null && r.cashedOut ? null : r));
      }, 2_500);
    } catch (err) {
      setPhase('running');
      console.warn('[tower] cashout failed', err);
    }
  }, [identity, round, phase, credit, recordStat, refreshRecent, addInventoryItem]);

  // ---- Render ------------------------------------------------------------
  const activeWidth = round?.width ?? TOWER_DIFFICULTY_CONFIG[difficulty].width;

  const effectiveRecent: TowerHistoryItem[] =
    recent.length > 0
      ? recent
      : localStats.slice(0, 30).map((r) => ({
          roundId: r.roundId,
          multiplier: r.multiplier,
          busted: r.busted,
          difficulty: r.difficulty,
        }));

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        disabled: phase !== 'idle' || mode !== 'skin',
      }}
    >
    <div className="tower-page">
      <section className="tower-hero">
        <Image
          src="/scenes/tower-hero.jpg"
          alt=""
          aria-hidden
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 1180px"
          className="tower-hero__bg"
        />
        <div className="tower-hero__veil" aria-hidden />
        <div className="tower-hero__content">
          <div className="tower-hero__badge">8 kat · 3 zorluk · 9.21× max</div>
          <h1 className="tower-hero__title">Tower</h1>
          <p className="tower-hero__sub">
            Her katta güvenli taşı seç, tuzaktan kaç. Patlamadan önce çekil.
          </p>
        </div>
      </section>

      <div className="tower-page__body">
        <aside className="tower-page__sidebar">
          <div className="tower-sidebar-stats">
            <div>
              <span className="tower-sidebar-stats__label">Kat</span>
              <span className="tower-sidebar-stats__row">
                <span className="tower-sidebar-stats__value">
                  {(round ? currentMult : 1).toFixed(2)}×
                </span>
                <span className="tower-sidebar-stats__next">
                  →{' '}
                  {(round?.nextMultiplier ??
                    floorMultiplier(towerMultiplier(safeRows + 1, round?.difficulty ?? difficulty))).toFixed(2)}
                  ×
                </span>
              </span>
            </div>
            <div>
              <span className="tower-sidebar-stats__label">Kazanç</span>
              <span className="tower-sidebar-stats__value tower-sidebar-stats__value--accent">
                {formatUsd(potential)}
              </span>
            </div>
          </div>
          <TowerBetPanel
            mode={mode}
            onChangeMode={setMode}
            betInput={betInput}
            onChangeBetInput={setBetInput}
            balanceCC={balance}
            difficulty={difficulty}
            onChangeDifficulty={setDifficulty}
            phase={phase}
            safeRows={safeRows}
            currentMultiplier={currentMult}
            potentialPayoutCC={potential}
            onStart={handleStart}
            onCashout={handleCashout}
            selectedSkinCount={selectedSkinIds.length}
            selectedSkinValueCC={selectedSkinValueCC}
            onClearSkins={onClearSkins}
          />
        </aside>

        <section className="tower-page__board" ref={boardRef}>
          <div className="tower-board-shell">
            <TowerBoard
              height={TOWER_HEIGHT}
              width={activeWidth}
              visuals={visuals}
              rowMultipliers={rowMultipliers}
              activeRow={activeRow}
              onTileClick={handleReveal}
              onTileHover={() => playSound('hover')}
              shake={shake}
            />

            <CrashFX containerRef={boardRef} handleRef={fxRef} />
          </div>

          {effectiveRecent.length > 0 ? (
            <div className="tower-recent">
              <span className="tower-recent__label">Geçmiş</span>
              <TowerHistoryStrip rounds={effectiveRecent} />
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
