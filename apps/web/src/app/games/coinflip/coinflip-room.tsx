'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Swords, Trophy, Users, Volume2, VolumeX, Zap } from 'lucide-react';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { useWallet } from '@/lib/store';
import { parseUsd } from '@/lib/format';
import { getOrCreateCoinflipIdentity, type CoinflipIdentity } from './coinflip-identity';
import { CreateForm } from './create-form';
import { CoinflipCard, type CoinflipCardData } from './coinflip-card';
import { FightOverlay } from './fight-overlay';
import {
  getMuted, setMuted, unlockAudio,
  sfxCreate, sfxJoin, sfxWin, sfxLoss,
} from './coinflip-audio';

interface SerialisedCoinflip {
  id: string;
  createdAt: number;
  createdBy: { playerId: string; username: string };
  side: CoinflipSide;
  betCC: string;
  opponent: { playerId: string; username: string } | null;
  joinedAt: number | null;
  state: 'open' | 'fighting' | 'settled' | 'archived';
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  revealedServerSeed: string | null;
  result: {
    winnerSide: CoinflipSide;
    winnerId: string;
    payoutCC: string;
    rngParity: 0 | 1;
    rngRaw: string;
  } | null;
  fightStartedAt: number | null;
  settledAt: number | null;
}

interface Snapshot {
  open: SerialisedCoinflip[];
  active: SerialisedCoinflip[];
  recent: SerialisedCoinflip[];
  timings: { fightMs: number; settledRetentionMs: number; openExpiryMs: number };
}

const POLL_MS = 800;

function toCardData(cf: SerialisedCoinflip): CoinflipCardData {
  return {
    id: cf.id,
    createdBy: cf.createdBy,
    side: cf.side,
    betCC: cf.betCC,
    opponent: cf.opponent,
    state: cf.state === 'archived' ? 'settled' : cf.state,
    result:
      cf.result === null
        ? null
        : {
            winnerSide: cf.result.winnerSide,
            winnerId: cf.result.winnerId,
            payoutCC: cf.result.payoutCC,
          },
  };
}

export function CoinflipRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);

  const balance = useMemo(() => {
    try { return BigInt(balanceCC); } catch { return 0n; }
  }, [balanceCC]);

  const [identity, setIdentity] = useState<CoinflipIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [side, setSide] = useState<CoinflipSide>('T');
  const [betInput, setBetInput] = useState('1.00');
  const [muted, setMutedState] = useState(true);
  const [overlayId, setOverlayId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);

  // Settled rounds that have already triggered a win/loss SFX — avoid double-firing.
  const settledHandledRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setIdentity(getOrCreateCoinflipIdentity());
    initialiseIfNeeded?.();
    setMutedState(getMuted());
  }, [initialiseIfNeeded]);

  // Lobby polling
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch('/api/games/coinflip/state', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as Snapshot;
        if (!cancelled) setSnap(data);
      } catch { /* ignore network blips */ }
    };
    void run();
    const handle = window.setInterval(run, POLL_MS);
    return () => { cancelled = true; window.clearInterval(handle); };
  }, []);

  // When a coinflip I'm involved in settles, fire SFX + wallet credit, exactly once.
  useEffect(() => {
    if (snap === null || identity === null) return;
    for (const cf of snap.recent) {
      if (settledHandledRef.current.has(cf.id)) continue;
      const isParticipant =
        cf.createdBy.playerId === identity.playerId ||
        (cf.opponent !== null && cf.opponent.playerId === identity.playerId);
      if (!isParticipant || cf.result === null) continue;
      const iWon = cf.result.winnerId === identity.playerId;
      if (iWon) {
        credit(BigInt(cf.result.payoutCC));
        sfxWin(1.95);
      } else {
        sfxLoss();
      }
      settledHandledRef.current.add(cf.id);
    }
  }, [snap, identity, credit]);

  // If we're currently watching an overlay and that coinflip just settled, keep it open
  // for 4sn (handled in overlay). If the coinflip disappears (archived), close overlay.
  useEffect(() => {
    if (overlayId === null || snap === null) return;
    const stillExists =
      snap.active.some((cf) => cf.id === overlayId) ||
      snap.recent.some((cf) => cf.id === overlayId);
    if (!stillExists) setOverlayId(null);
  }, [snap, overlayId]);

  const handleCreate = useCallback(async () => {
    if (identity === null || creating) return;
    const bet = parseUsd(betInput);
    if (bet === null || bet < 10n || bet > balance) return;

    setCreating(true);
    unlockAudio();

    if (!debit(bet)) {
      setCreating(false);
      return;
    }

    try {
      const res = await fetch('/api/games/coinflip/create', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          playerId: identity.playerId,
          username: identity.username,
          side,
          betCC: bet.toString(),
        }),
      });
      if (!res.ok) {
        credit(bet);
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        console.warn('[coinflip] create failed', json.error);
        return;
      }
      sfxCreate();
    } catch (err) {
      credit(bet);
      console.warn('[coinflip] create error', err);
    } finally {
      setCreating(false);
    }
  }, [identity, betInput, balance, side, creating, debit, credit]);

  const handleJoin = useCallback(async (coinflipId: string) => {
    if (identity === null || joining !== null) return;
    if (snap === null) return;
    const target = snap.open.find((cf) => cf.id === coinflipId);
    if (target === undefined) return;
    const bet = BigInt(target.betCC);
    if (bet > balance) return;

    setJoining(coinflipId);
    unlockAudio();

    if (!debit(bet)) {
      setJoining(null);
      return;
    }

    try {
      const res = await fetch('/api/games/coinflip/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          playerId: identity.playerId,
          username: identity.username,
          coinflipId,
        }),
      });
      if (!res.ok) {
        credit(bet);
        return;
      }
      sfxJoin();
      setOverlayId(coinflipId);
    } catch {
      credit(bet);
    } finally {
      setJoining(null);
    }
  }, [identity, snap, balance, joining, debit, credit]);

  const handleToggleMute = useCallback(() => {
    setMutedState((prev) => {
      const next = !prev;
      setMuted(next);
      return next;
    });
  }, []);

  const myPlayerId = identity?.playerId ?? '';
  const openList = snap?.open ?? [];
  const activeList = snap?.active ?? [];
  const recentList = snap?.recent ?? [];
  const hasAny = openList.length + activeList.length > 0;

  const overlayCf = useMemo(() => {
    if (overlayId === null || snap === null) return null;
    return (
      snap.active.find((cf) => cf.id === overlayId) ??
      snap.recent.find((cf) => cf.id === overlayId) ??
      null
    );
  }, [snap, overlayId]);

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      <Hero
        muted={muted}
        onToggleMute={handleToggleMute}
        openCount={openList.length}
        activeCount={activeList.length}
      />

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <CreateForm
          side={side}
          onChangeSide={setSide}
          betInput={betInput}
          onChangeBet={setBetInput}
          balanceCC={balance}
          signedIn={identity !== null}
          onCreate={handleCreate}
          disabled={creating}
        />

        <div className="flex flex-col gap-4">
          {activeList.length > 0 && (
            <Section
              title="Canlı Maçlar"
              icon={<span className="inline-block size-2 animate-pulse rounded-full" style={{ background: '#f43f5e' }} />}
              count={activeList.length}
              color="#f43f5e"
            >
              <div className="flex flex-col gap-2">
                {activeList.map((cf) => (
                  <CoinflipCard
                    key={cf.id}
                    data={toCardData(cf)}
                    myPlayerId={myPlayerId}
                    canJoin={false}
                    onJoin={() => {}}
                    onWatch={(id) => setOverlayId(id)}
                  />
                ))}
              </div>
            </Section>
          )}

          {openList.length > 0 && (
            <Section
              title="Rakip Bekleyen"
              icon={<Users size={14} />}
              count={openList.length}
              color="rgba(255,255,255,0.5)"
            >
              <div className="flex flex-col gap-2">
                {openList.map((cf) => (
                  <CoinflipCard
                    key={cf.id}
                    data={toCardData(cf)}
                    myPlayerId={myPlayerId}
                    canJoin={BigInt(cf.betCC) <= balance && joining === null}
                    onJoin={handleJoin}
                  />
                ))}
              </div>
            </Section>
          )}

          {!hasAny && <EmptyLobby />}

          {recentList.length > 0 && (
            <Section
              title="Biten"
              icon={<Zap size={14} />}
              count={recentList.length}
              color="rgba(255,255,255,0.5)"
            >
              <div className="flex flex-col gap-2">
                {recentList.slice(0, 8).map((cf) => (
                  <CoinflipCard
                    key={cf.id}
                    data={toCardData(cf)}
                    myPlayerId={myPlayerId}
                    canJoin={false}
                    onJoin={() => {}}
                  />
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>

      {overlayCf !== null && identity !== null && (
        <FightOverlay
          open={overlayId !== null}
          onClose={() => setOverlayId(null)}
          betCC={overlayCf.betCC}
          creator={{
            playerId: overlayCf.createdBy.playerId,
            username: overlayCf.createdBy.username,
            side: overlayCf.side,
          }}
          opponent={
            overlayCf.opponent === null
              ? null
              : {
                  playerId: overlayCf.opponent.playerId,
                  username: overlayCf.opponent.username,
                  side: overlayCf.side === 'T' ? 'CT' : 'T',
                }
          }
          state={overlayCf.state === 'fighting' ? 'fighting' : 'settled'}
          result={
            overlayCf.result === null
              ? null
              : {
                  winnerSide: overlayCf.result.winnerSide,
                  winnerId: overlayCf.result.winnerId,
                  payoutCC: overlayCf.result.payoutCC,
                }
          }
          myPlayerId={identity.playerId}
        />
      )}
    </div>
  );
}

function Hero({
  muted, onToggleMute, openCount, activeCount,
}: {
  muted: boolean;
  onToggleMute: () => void;
  openCount: number;
  activeCount: number;
}) {
  return (
    <section
      className="relative flex min-h-[200px] flex-wrap items-end justify-between gap-3 overflow-hidden rounded-2xl border p-6 sm:p-7"
      style={{
        borderColor: 'rgba(255,255,255,0.06)',
        background: '#13161c',
      }}
    >
      <Image
        src="/scenes/coinflip-hero.jpg"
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
            borderColor: 'rgba(16,185,129,0.5)',
            color: '#34d399',
            background: 'rgba(16,185,129,0.10)',
          }}
        >
          <Swords size={11} /> 1v1 · %50/50 · Provably Fair
        </div>
        <h1
          className="uppercase leading-none"
          style={{
            color: 'rgba(255,255,255,0.96)',
            fontFamily: 'var(--font-display), sans-serif',
            fontWeight: 700,
            fontSize: 56,
            letterSpacing: '0.01em',
          }}
        >
          Coinflip
        </h1>
        <p className="mt-1 max-w-[480px] text-[13px]" style={{ color: 'rgba(255,255,255,0.65)' }}>
          T (turuncu) vs CT (mavi). Tarafını seç, bahisini koy, rakibini bekle. Kazanan toplam potu alır.
        </p>
        <div className="mt-1 flex items-center gap-3 text-[11px]" style={{ color: 'rgba(255,255,255,0.5)' }}>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block size-1.5 animate-pulse rounded-full" style={{ background: '#f43f5e' }} />
            <span className="font-semibold tabular-nums" style={{ color: 'rgba(255,255,255,0.85)' }}>{activeCount}</span> canlı
          </span>
          <span>·</span>
          <span>
            <span className="font-semibold tabular-nums" style={{ color: 'rgba(255,255,255,0.85)' }}>{openCount}</span> rakip bekleyen
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleMute}
        className="relative z-[1] inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:border-white/30"
        style={{
          borderColor: 'rgba(255,255,255,0.14)',
          background: 'rgba(0,0,0,0.4)',
          color: 'rgba(255,255,255,0.75)',
        }}
        aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
      >
        {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
    </section>
  );
}

function Section({
  title, icon, count, color, children,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest" style={{ color }}>
        {icon} {title} · {count}
      </h2>
      {children}
    </section>
  );
}

function EmptyLobby() {
  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-dashed p-12 text-center"
      style={{ borderColor: 'rgba(255,255,255,0.08)', minHeight: 280 }}
    >
      <Image
        src="/scenes/coinflip-empty.jpg"
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1280px) 100vw, 800px"
        className="object-cover"
        style={{ opacity: 0.35 }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'linear-gradient(180deg, rgba(11,13,18,0.55) 0%, rgba(11,13,18,0.85) 100%)' }}
      />
      <div className="relative z-[1] flex flex-col items-center gap-2">
        <Trophy size={28} style={{ color: 'rgba(255,255,255,0.45)' }} />
        <div className="text-[15px] font-bold" style={{ color: 'rgba(255,255,255,0.92)' }}>
          Şu an aktif maç yok
        </div>
        <div className="text-[12px]" style={{ color: 'rgba(255,255,255,0.55)' }}>
          İlk maçı sen kur, rakip bekleyecek.
        </div>
      </div>
    </div>
  );
}
