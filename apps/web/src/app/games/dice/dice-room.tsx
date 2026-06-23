'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Trophy, Volume2, VolumeX } from 'lucide-react';
import { DICE_DEFAULT_GUESS, DICE_HOUSE_EDGE_PCT } from '@crazycase/game-dice';
import { useWallet } from '@/lib/store';
import { useDiceStats } from '@/lib/dice-stats';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { formatUsd } from '@/lib/format';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { DiceBetPanel, type BetMode, type PanelPhase } from './bet-panel';
import { DiceHistoryStrip, type DiceHistoryItem } from './history-strip';
import { getOrCreateDiceIdentity, type DiceIdentity } from './dice-identity';
import { playSound, setMuted } from './dice-audio';
import { Dice3D, DiceNumberFlip } from './dice-3d';
import './dice.css';

const BIG_WIN_MULT = 5;
const FIXED_MULTIPLIER = 6 * (1 - DICE_HOUSE_EDGE_PCT / 100);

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

export function DiceRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const balance = useMemo(() => {
    try { return BigInt(balanceCC); } catch { return 0n; }
  }, [balanceCC]);

  const recordStat = useDiceStats((s) => s.recordRound);
  const localStats = useDiceStats((s) => s.rounds);
  const inventory = useWallet((s) => s.inventory);
  const setInventory = useWallet((s) => s.setInventory);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);

  const [identity, setIdentity] = useState<DiceIdentity | null>(null);
  const [phase, setPhase] = useState<PanelPhase>('idle');
  const [mode, setMode] = useState<BetMode>('cc');
  const [betInput, setBetInput] = useState<string>('1.00');
  const [guess, setGuess] = useState<number>(DICE_DEFAULT_GUESS);
  /** Son atılan zar — yüz görseli + 3D cube hedef yüzü. */
  const [lastRoll, setLastRoll] = useState<number | null>(null);
  /** Son sonuç (won/lost) — overlay banner için. */
  const [lastResult, setLastResult] = useState<null | {
    won: boolean;
    payoutCC: bigint;
    roll: number;
    multiplier: number;
    /** Skin name + image when the win was paid in skin (skin mode). */
    wonSkin: { name: string; imageUrl: string; priceCC: bigint } | null;
  }>(null);
  const [muted, setMutedState] = useState<boolean>(false);

  const fxRef = useRef<CrashFXHandle | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);

  // Skin mode — bağlı: kullanıcı sağ envanter sidebar'ından seçim yapar,
  // InventorySelectionProvider üzerinden buraya akar.
  const [selectedSkinIds, setSelectedSkinIds] = useState<string[]>([]);
  const selectedSkinValueCC = useMemo<bigint>(() => {
    const ids = new Set(selectedSkinIds);
    return inventory
      .filter((it) => ids.has(it.instanceId))
      .reduce<bigint>((sum, it) => sum + it.skin.priceCC, 0n);
  }, [selectedSkinIds, inventory]);
  const onClearSkins = useCallback(() => setSelectedSkinIds([]), []);

  // Init
  useEffect(() => {
    setIdentity(getOrCreateDiceIdentity());
    initialiseIfNeeded?.();
  }, [initialiseIfNeeded]);

  useEffect(() => { setMuted(muted); }, [muted]);

  // Session init (server tarafında lazy; ilk roll'da otomatik kurar, manual init gerekmez)
  // ama existing pattern için bir kez warm-up:
  useEffect(() => {
    if (identity === null) return;
    void fetch('/api/games/dice/session/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientPlayerId: identity.playerId,
        clientUsername: identity.username,
      }),
    }).catch(() => { /* ignore */ });
  }, [identity]);

  // Roll
  const handleRoll = useCallback(async () => {
    if (identity === null || phase !== 'idle') return;

    const betCC = mode === 'skin' ? selectedSkinValueCC : (parseUsdInput(betInput) ?? 0n);
    const sourceInventoryId = mode === 'skin' ? (selectedSkinIds[0] ?? null) : null;
    if (mode === 'cc') {
      if (betCC < 10n) return;
      if (betCC > balance) return;
      if (!debit(betCC)) return;
    } else if (sourceInventoryId === null) {
      return;
    }

    setPhase('rolling');
    setLastResult(null);
    playSound('roll-start');

    try {
      const res = await fetch('/api/games/dice/round/roll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode,
          betCC: mode === 'cc' ? betCC.toString() : undefined,
          sourceInventoryId: mode === 'skin' ? sourceInventoryId : undefined,
          guess,
          clientPlayerId: identity.playerId,
          clientUsername: identity.username,
        }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? 'Roll başarısız');
      }
      const json = (await res.json()) as {
        ok: boolean;
        roll: {
          roundId: string;
          roll: number;
          guess: number;
          won: boolean;
          multiplier: number;
          betCC: string;
          payoutCC: string;
          wonSkin: {
            id: string;
            inventoryId: string;
            name: string;
            imageUrl: string;
            rarity: string;
            priceCC: string;
          } | null;
        };
      };
      const r = json.roll;
      const payoutCC = BigInt(r.payoutCC);

      // Skin mode: the server already DELETEd the source inventory row.
      // Drop it from the local store so the sidebar updates immediately.
      if (mode === 'skin' && sourceInventoryId !== null) {
        setInventory(inventory.filter((it) => it.instanceId !== sourceInventoryId));
        setSelectedSkinIds([]);
      }

      // Spin sırasında ~3sn cube döner, sonra durur.
      window.setTimeout(() => {
        setLastRoll(r.roll);
        setPhase(r.won ? 'settled-win' : 'settled-bust');

        if (r.won) {
          if (mode === 'cc') credit(payoutCC);
          if (mode === 'skin' && r.wonSkin !== null) {
            addInventoryItem({
              instanceId: r.wonSkin.inventoryId,
              skin: {
                id: r.wonSkin.id,
                weapon: r.wonSkin.name.split(' | ')[0] ?? '',
                name: r.wonSkin.name.split(' | ')[1]?.split(' (')[0] ?? r.wonSkin.name,
                rarity: mapPoolRarity(r.wonSkin.rarity),
                exterior: 'FT',
                priceCC: BigInt(r.wonSkin.priceCC),
                imageUrl: r.wonSkin.imageUrl,
              },
              acquiredAt: Date.now(),
              source: 'trade',
            });
          }
          playSound(r.multiplier >= BIG_WIN_MULT ? 'big-win' : 'win');
          const board = boardRef.current;
          if (board) {
            const rect = board.getBoundingClientRect();
            fxRef.current?.flashWin();
            fxRef.current?.fireConfetti({
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 3,
              intensity: r.multiplier >= BIG_WIN_MULT ? 1.6 : 0.8,
            });
            if (r.multiplier >= BIG_WIN_MULT) {
              fxRef.current?.shakeScreen('soft');
            }
          }
        } else {
          playSound('loss');
          fxRef.current?.flashCrash();
        }

        setLastResult({
          won: r.won,
          payoutCC,
          roll: r.roll,
          multiplier: r.multiplier,
          wonSkin: r.wonSkin === null ? null : {
            name: r.wonSkin.name,
            imageUrl: r.wonSkin.imageUrl,
            priceCC: BigInt(r.wonSkin.priceCC),
          },
        });

        recordStat({
          roundId: r.roundId,
          betCC: r.betCC,
          payoutCC: r.payoutCC,
          multiplier: r.multiplier,
          guess: r.guess,
          roll: r.roll,
          won: r.won,
          endedAt: Date.now(),
        });

        // 2500ms sonra phase'i temizle, lastResult banner kalır
        window.setTimeout(() => {
          setPhase('idle');
        }, 2500);
      }, 3000);
    } catch (err) {
      // Geri ödeme
      if (mode === 'cc' && betCC > 0n) credit(betCC);
      setPhase('idle');
      console.warn('[dice] roll failed', err);
    }
  }, [identity, phase, mode, betInput, balance, guess, debit, credit, recordStat, selectedSkinIds, selectedSkinValueCC, inventory, setInventory, addInventoryItem]);

  const historyItems: DiceHistoryItem[] = useMemo(() => (
    localStats.slice(0, 30).map((r) => ({
      roundId: r.roundId,
      multiplier: r.multiplier,
      roll: r.roll,
      guess: r.guess,
      won: r.won,
    }))
  ), [localStats]);

  // 3D cube'un göstereceği yüz: rolling iken son rolled (yoksa default 6); rolling=false ise lastRoll
  const displayFace = lastRoll ?? guess;

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: selectedSkinIds,
        onSelectionChange: (ids) => setSelectedSkinIds(ids.slice(0, 1)),
        disabled: phase !== 'idle' || mode !== 'skin',
      }}
    >
    <div className="dice-page">
      <CrashFX containerRef={boardRef} handleRef={fxRef} />

      {/* Hero */}
      <section className="dice-hero">
        <Image
          src="/scenes/dice-hero.jpg"
          alt=""
          aria-hidden
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 1180px"
          className="dice-hero__bg"
        />
        <div className="dice-hero__veil" aria-hidden />
        <div className="dice-hero__content">
          <div className="dice-hero__badge">1-6 · %16.67 şans · 5.7× ödül</div>
          <h1 className="dice-hero__title">Dice</h1>
          <p className="dice-hero__sub">
            Bir sayı seç, zarı at. Tuttursan 5.7× kazanırsın. Provably Fair.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMutedState((m) => !m)}
          className="dice-hero__mute"
          aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </section>

      <div className="dice-page__body">
        <aside className="dice-page__sidebar">
          <DiceBetPanel
            mode={mode}
            onChangeMode={setMode}
            betInput={betInput}
            onChangeBetInput={setBetInput}
            balanceCC={balance}
            guess={guess}
            onChangeGuess={setGuess}
            phase={phase}
            multiplier={FIXED_MULTIPLIER}
            onRoll={handleRoll}
            selectedSkinCount={selectedSkinIds.length}
            selectedSkinValueCC={selectedSkinValueCC}
            onClearSkins={onClearSkins}
          />
        </aside>

        <section className="dice-page__board" ref={boardRef}>
          <div className="dice-board-shell">
            <div className="dice-board-stats">
              <div>
                <span className="dice-board-stats__label">Tahmin</span>
                <span className="dice-board-stats__value">{guess}</span>
              </div>
              <div>
                <span className="dice-board-stats__label">Sonuç</span>
                <span className="dice-board-stats__value dice-board-stats__value--accent">
                  <DiceNumberFlip value={phase === 'rolling' ? null : lastRoll} />
                </span>
              </div>
              <div>
                <span className="dice-board-stats__label">Ödül</span>
                <span className="dice-board-stats__value">
                  {FIXED_MULTIPLIER.toFixed(2)}×
                </span>
              </div>
            </div>

            <div className="dice-board-cube">
              <Dice3D
                face={displayFace}
                rolling={phase === 'rolling'}
                size={260}
              />
            </div>

            {lastResult !== null && phase !== 'rolling' && (
              <div
                className="dice-board-banner"
                data-won={lastResult.won}
              >
                {lastResult.won ? (
                  lastResult.wonSkin !== null ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="dice-board-banner__skin" src={lastResult.wonSkin.imageUrl} alt="" />
                      <span className="dice-board-banner__label">Kazandın</span>
                      <span className="dice-board-banner__amount">
                        {lastResult.wonSkin.name} · {formatUsd(lastResult.wonSkin.priceCC)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="dice-board-banner__label">Kazandın</span>
                      <span className="dice-board-banner__amount">
                        +{formatUsd(lastResult.payoutCC - (parseUsdInput(betInput) ?? 0n))}
                      </span>
                    </>
                  )
                ) : (
                  <>
                    <span className="dice-board-banner__label">Tutmadı</span>
                    <span className="dice-board-banner__amount">Zar {lastResult.roll} geldi</span>
                  </>
                )}
              </div>
            )}
          </div>

          {historyItems.length > 0 && (
            <div className="dice-recent">
              <span className="dice-recent__label">
                <Trophy size={14} /> Son atışlar
              </span>
              <DiceHistoryStrip rounds={historyItems} />
            </div>
          )}
        </section>
      </div>
    </div>
    </InventorySelectionProvider>
  );
}
