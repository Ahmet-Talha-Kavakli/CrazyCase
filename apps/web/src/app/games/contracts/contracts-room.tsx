'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX, Trash2, PackageOpen } from 'lucide-react';
import Link from 'next/link';
import { useUser } from '@clerk/nextjs';
import { ContractsHero } from './contracts-hero';
import { useWallet, type InventoryItem } from '@/lib/store';
import type { UpgraderPoolItem } from '@/lib/upgrader-pool.generated';
import { useSkinPool } from '@/lib/use-skin-pool';
import { InventorySelectionProvider } from '@/lib/inventory-selection-context';
import { useGlobalSidebar } from '@/lib/global-sidebar-store';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { StepHeader } from './step-header';
import { SlotGrid } from './slot-grid';
import { DifficultySelector, type Difficulty } from './difficulty-selector';
import { CarouselReveal, type CarouselRevealHandle } from './carousel-reveal';
import { getOrCreateContractsIdentity, type ContractsIdentity } from './contracts-identity';
import { playTick, playWin, playLoss, playAnticipation, setMuted, unlockAudio } from './contracts-audio';
import './contracts.css';

type Phase = 'idle' | 'spinning' | 'settled-win' | 'settled-bust';

const SLOT_COUNT = 10;
const MIN_INPUTS = 3;
const BIG_WIN_MULT = 5;
const MIN_TOTAL_CC = 100n; // $1.00 server guard

// Multiplier bands per difficulty — mirrored from packages/games/contracts/src/types.ts
const DIFF_CONFIG: Record<Difficulty, { min: number; max: number; edge: number }> = {
  easy:   { min: 0.6, max: 1.6, edge: 0.95 },
  medium: { min: 0.3, max: 3.0, edge: 0.92 },
  hard:   { min: 0.1, max: 8.0, edge: 0.88 },
};

function mapRarity(serverRarity: string): UpgraderPoolItem['rarity'] {
  const r = serverRarity.toLowerCase();
  if (r.includes('mil-spec') || r.includes('milspec') || r.includes('industrial') || r.includes('consumer')) return 'milspec';
  if (r.includes('restricted')) return 'restricted';
  if (r.includes('classified')) return 'classified';
  if (r.includes('covert')) return 'covert';
  if (r.includes('knife') || r.includes('exotic')) return 'knife';
  if (r.includes('glove') || r.includes('extraordinary')) return 'glove';
  return 'restricted';
}

/** Convert an inventory item to a pool-shaped item for visual reuse. */
function invToPoolItem(inv: InventoryItem): UpgraderPoolItem {
  return {
    id: inv.instanceId,
    hashName: inv.skin.name,
    displayName: `${inv.skin.weapon} | ${inv.skin.name}`,
    rarity: mapRarity(inv.skin.rarity as unknown as string),
    priceCC: Number(inv.skin.priceCC),
    image: inv.skin.imageUrl,
    nameColor: null,
    steamSellListings: null,
  };
}

export function ContractsRoom() {
  const { isSignedIn, isLoaded: clerkLoaded } = useUser();
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const credit = useWallet((s) => s.credit);
  const inventory = useWallet((s) => s.inventory);
  const balance = useMemo(() => {
    try { return BigInt(balanceCC); } catch { return 0n; }
  }, [balanceCC]);

  const inventoryById = useMemo<Map<string, InventoryItem>>(
    () => new Map(inventory.map((it) => [it.instanceId, it])),
    [inventory],
  );

  const openGlobalSidebar = useGlobalSidebar((s) => s.open);
  const { items: skinPool, byId: skinPoolById } = useSkinPool();

  const [identity, setIdentity] = useState<ContractsIdentity | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  /** Selected inventory instance ids — drives slots + skin-mode bet. */
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [muted, setMutedState] = useState<boolean>(false);
  const [revealResult, setRevealResult] = useState<null | {
    won: boolean;
    wonSkin: UpgraderPoolItem;
    netCC: bigint;
    inputCC: bigint;
    wonCC: bigint;
  }>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fxRef = useRef<CrashFXHandle | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const carouselRef = useRef<CarouselRevealHandle | null>(null);

  useEffect(() => {
    setIdentity(getOrCreateContractsIdentity());
    initialiseIfNeeded?.();
    // Open the inventory sidebar automatically — contracts requires picking
    // skins from inventory, so the panel should be visible on entry.
    openGlobalSidebar();
  }, [initialiseIfNeeded, openGlobalSidebar]);

  // Lock page scroll — the contracts board is designed to fit one viewport
  // and not bleed below the fold.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  useEffect(() => { setMuted(muted); }, [muted]);
  useEffect(() => {
    if (identity === null) return;
    void fetch('/api/games/contracts/session/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        clientPlayerId: identity.playerId,
        clientUsername: identity.username,
      }),
    }).catch(() => { /* ignore */ });
  }, [identity]);

  // Hard cap on selection to SLOT_COUNT.
  const cappedSelectedIds = useMemo(
    () => selectedIds.slice(0, SLOT_COUNT),
    [selectedIds],
  );

  // Slots: derive from selectedIds → InventoryItem mapping → pool-shape for UI.
  const slots = useMemo<(UpgraderPoolItem | null)[]>(() => {
    const out: (UpgraderPoolItem | null)[] = Array(SLOT_COUNT).fill(null);
    cappedSelectedIds.forEach((id, i) => {
      const inv = inventoryById.get(id);
      if (inv !== undefined) out[i] = invToPoolItem(inv);
    });
    return out;
  }, [cappedSelectedIds, inventoryById]);

  const filledCount = slots.filter((s) => s !== null).length;
  const totalCC = useMemo<bigint>(
    () => cappedSelectedIds.reduce<bigint>((sum, id) => {
      const inv = inventoryById.get(id);
      return inv === undefined ? sum : sum + inv.skin.priceCC;
    }, 0n),
    [cappedSelectedIds, inventoryById],
  );

  const config = DIFF_CONFIG[difficulty];
  const minOutputCC = useMemo(
    () => BigInt(Math.floor(Number(totalCC) * config.min)),
    [totalCC, config],
  );
  const maxOutputCC = useMemo(
    () => BigInt(Math.floor(Number(totalCC) * config.max * config.edge)),
    [totalCC, config],
  );

  const handleRemoveSlot = useCallback((index: number) => {
    if (phase !== 'idle') return;
    setSelectedIds((prev) => prev.filter((_, i) => i !== index));
  }, [phase]);

  const handleClearAll = useCallback(() => {
    if (phase !== 'idle') return;
    setSelectedIds([]);
  }, [phase]);

  const canRun =
    phase === 'idle'
    && isSignedIn === true
    && filledCount >= MIN_INPUTS
    && totalCC >= MIN_TOTAL_CC;

  const handleRun = useCallback(async () => {
    console.log('[contracts] handleRun called', { identity: identity?.playerId, canRun, isSignedIn, filledCount, totalCC: totalCC.toString(), selectedIds: cappedSelectedIds });
    if (identity === null) {
      console.warn('[contracts] no identity, abort');
      return;
    }
    if (!canRun) {
      console.warn('[contracts] canRun=false', { phase, isSignedIn, filledCount, totalCC: totalCC.toString(), MIN_TOTAL_CC: MIN_TOTAL_CC.toString() });
      return;
    }
    unlockAudio();

    setPhase('spinning');
    setRevealResult(null);

    playAnticipation(380);
    await new Promise((r) => setTimeout(r, 380));

    try {
      const res = await fetch('/api/games/contracts/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'skin',
          difficulty,
          inventoryIds: cappedSelectedIds,
          clientPlayerId: identity.playerId,
          clientUsername: identity.username,
        }),
      });
      console.log('[contracts] response status', res.status);
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        console.warn('[contracts] server error', json);
        throw new Error(json.error ?? 'Kontrat başarısız');
      }
      const json = (await res.json()) as {
        ok: boolean;
        round: {
          roundId: string;
          inputValueCC: string;
          difficulty: string;
          wonSkin: {
            id: string;
            name: string;
            imageUrl: string;
            rarity: string;
            priceCC: string;
          };
          netCC: string;
        };
      };
      const r = json.round;
      const wonCC = BigInt(r.wonSkin.priceCC);
      const netCC = BigInt(r.netCC);
      const won = netCC > 0n;

      const synthetic: UpgraderPoolItem = skinPoolById.get(r.wonSkin.id)
        ?? {
          id: r.wonSkin.id,
          hashName: r.wonSkin.name,
          displayName: r.wonSkin.name,
          rarity: mapRarity(r.wonSkin.rarity),
          priceCC: Number(wonCC),
          image: r.wonSkin.imageUrl,
          nameColor: null,
          steamSellListings: null,
        };

      await carouselRef.current?.spinTo(synthetic, 5200);

      setPhase(won ? 'settled-win' : 'settled-bust');
      setRevealResult({ won, wonSkin: synthetic, netCC, inputCC: totalCC, wonCC });

      if (won) {
        playWin(Number(wonCC) / Number(totalCC) >= BIG_WIN_MULT);
        const board = boardRef.current;
        if (board) {
          const rect = board.getBoundingClientRect();
          fxRef.current?.flashWin();
          fxRef.current?.fireConfetti({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 3,
            intensity: 1.2,
          });
        }
      } else {
        playLoss();
        fxRef.current?.flashCrash();
      }

      // The won skin is already credited to inventory server-side. Just refresh.
      // Force wallet store refresh (touch initialise to re-pull balance).
      void credit;

      window.setTimeout(() => {
        setPhase('idle');
        setRevealResult(null);
        carouselRef.current?.reset();
        setSelectedIds([]);
      }, 3500);
    } catch (err) {
      setPhase('idle');
      carouselRef.current?.reset();
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[contracts] run failed', err);
      setErrorMsg(message);
      // Auto-clear after 6s so the page doesn't stay polluted.
      window.setTimeout(() => setErrorMsg(null), 6000);
    }
  }, [identity, canRun, totalCC, difficulty, cappedSelectedIds, credit, skinPoolById]);

  const ctaLabel = (() => {
    if (clerkLoaded && isSignedIn !== true) return 'Giriş yap';
    if (phase === 'spinning') return 'Çalışıyor…';
    if (filledCount < MIN_INPUTS) return `Min ${MIN_INPUTS} skin`;
    if (totalCC < MIN_TOTAL_CC) return 'Min toplam $1.00';
    return 'KONTRATI ÇALIŞTIR';
  })();

  const showLoginGate = clerkLoaded && isSignedIn !== true;
  const showEmptyInventoryGate = clerkLoaded && isSignedIn === true && inventory.length === 0;

  // Selection cap helper for the sidebar — drop overflowing ids if user picks too many.
  const handleSelectionChange = useCallback((ids: string[]) => {
    if (phase !== 'idle') return;
    setSelectedIds(ids.slice(0, SLOT_COUNT));
  }, [phase]);

  return (
    <InventorySelectionProvider
      value={{
        selectedIds: cappedSelectedIds,
        onSelectionChange: handleSelectionChange,
        disabled: phase !== 'idle',
      }}
    >
      <div className="contracts-page">
        <CrashFX containerRef={boardRef} handleRef={fxRef} />

        <div className="contracts-page__bg" aria-hidden />

        <div className="contracts-page__inner">
          <ContractsHero />
          <StepHeader />

          <section className="contracts-board" ref={boardRef}>
            <div className="contracts-board__slots">
              <div className="contracts-board__slotsHead">
                <div>
                  <span className="contracts-board__slotsLabel">Slot ({filledCount}/{SLOT_COUNT})</span>
                  <strong>${(Number(totalCC) / 100).toFixed(2)}</strong>
                </div>
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={filledCount === 0 || phase !== 'idle'}
                  className="contracts-board__clear"
                  aria-label="Tüm slotları boşalt"
                >
                  <Trash2 size={14} aria-hidden /> Temizle
                </button>
              </div>
              <SlotGrid
                slots={slots}
                onRemoveSlot={handleRemoveSlot}
                disabled={phase !== 'idle'}
              />
              <button
                type="button"
                onClick={() => openGlobalSidebar()}
                disabled={phase !== 'idle' || filledCount >= SLOT_COUNT}
                className="contracts-board__addBtn"
              >
                <PackageOpen size={14} aria-hidden />
                {filledCount === 0 ? 'Envanterden seç' : 'Daha fazla ekle'}
              </button>
            </div>

            <div className="contracts-board__center">
              <CarouselReveal
                ref={carouselRef}
                pool={skinPool}
                tileWidth={140}
                onTick={(p) => playTick(p)}
              />
              <div className="contracts-board__rangeRow">
                <div>
                  <small>Hedef aralık</small>
                  <strong>
                    ${(Number(minOutputCC) / 100).toFixed(2)} – ${(Number(maxOutputCC) / 100).toFixed(2)}
                  </strong>
                </div>
              </div>

              {revealResult !== null && phase !== 'spinning' && (
                <div className="contracts-board__banner" data-won={revealResult.won}>
                  <span className="contracts-board__bannerLabel">
                    {revealResult.won ? 'KAZANDIN' : 'DÜŞÜK ÇIKTI'}
                  </span>
                  <span className="contracts-board__bannerAmount">
                    {revealResult.won ? '+' : ''}${(Number(revealResult.netCC) / 100).toFixed(2)}
                  </span>
                  <span className="contracts-board__bannerBreakdown">
                    ${(Number(revealResult.wonCC) / 100).toFixed(2)} kazandın · ${(Number(revealResult.inputCC) / 100).toFixed(2)} yatırdın
                  </span>
                </div>
              )}

              {errorMsg !== null && (
                <div className="contracts-board__banner contracts-board__banner--error" data-won="false">
                  <span className="contracts-board__bannerLabel">HATA</span>
                  <span className="contracts-board__bannerAmount">{errorMsg}</span>
                </div>
              )}
            </div>

            <div className="contracts-board__diff">
              <div className="contracts-board__diffLabel">Zorluk</div>
              <DifficultySelector
                selected={difficulty}
                onSelect={setDifficulty}
                disabled={phase !== 'idle'}
              />
              {showLoginGate ? (
                <Link href="/sign-in?redirect_url=/games/contracts" className="contracts-board__cta">
                  <span>GİRİŞ YAP</span>
                  <small>Skin envanterin için</small>
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={!canRun}
                  onClick={handleRun}
                  data-phase={phase}
                  className="contracts-board__cta"
                >
                  <span>{ctaLabel}</span>
                  {canRun && (
                    <small>
                      ${(Number(totalCC) / 100).toFixed(2)} · {filledCount} skin
                    </small>
                  )}
                </button>
              )}
            </div>
          </section>

          {showEmptyInventoryGate && (
            <div className="contracts-emptyHint">
              <PackageOpen size={32} aria-hidden />
              <h3>Envanterin boş</h3>
              <p>
                Kontrat çalıştırmak için elinde 3-10 skin olmalı. Skin kazanmak için case aç,
                upgrader oyna veya başka oyunlardan skin kazan.
              </p>
              <Link href="/games/case-opening" className="contracts-emptyHint__cta">
                Case aç
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMutedState((m) => !m)}
          className="contracts-mute"
          aria-label="Sesi aç/kapat"
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>
    </InventorySelectionProvider>
  );
}
