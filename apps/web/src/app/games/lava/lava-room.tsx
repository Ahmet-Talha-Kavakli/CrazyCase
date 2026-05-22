'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Flame, ShieldCheck, Sparkles, Users } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { potatoHeatAt } from '@crazycase/game-lava';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { useWallet } from '@/lib/store';
import { useLavaStats } from '@/lib/lava-stats';
import { formatCC } from '@/lib/format';
import { getOrCreateLavaIdentity, type LavaIdentity } from '@/lib/lava-identity';
import { LavaChart } from './lava-chart';
import { HistoryStrip, type HistoryStripItem } from './history-strip';
import { BetBar } from './bet-bar';
import { LiveBettorsPanel, type LiveBettor } from './live-bettors';
import { StatsStrip } from './stats-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';
import type { Phase } from '@/lib/lava-room';
import { cn } from '@crazycase/ui/lib/cn';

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

const POLL_INTERVAL_MS = 600;
const BIG_WIN_THRESHOLD_CC = 1000n;

export function LavaRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordLavaStat = useLavaStats((s) => s.recordRound);

  const [identity, setIdentity] = useState<LavaIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [betInput, setBetInput] = useState('100');
  const [autoCashoutInput, setAutoCashoutInput] = useState('2.00');
  const [error, setError] = useState<string | null>(null);
  const [liveMultiplier, setLiveMultiplier] = useState(1.0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [selectedRound, setSelectedRound] = useState<HistoryStripItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const rafRef = useRef<number | null>(null);
  const lastSettledRoundId = useRef<number | null>(null);
  const announcedCashouts = useRef<Set<string>>(new Set());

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
        const response = await fetch('/api/games/lava/state');
        if (!response.ok) return;
        const data = (await response.json()) as Snapshot;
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
    if (snap === null) return;
    if (snap.phase !== 'running') {
      setElapsedSec(0);
      setLiveMultiplier(
        snap.phase === 'crashed' && snap.crashPoint !== null ? snap.crashPoint : 1.0,
      );
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }
    const tick = () => {
      const elapsed = (Date.now() - snap.phaseStartedAt) / 1000;
      setElapsedSec(elapsed);
      setLiveMultiplier(potatoHeatAt(elapsed));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [snap]);

  // Settle local wallet + stats once per crashed round.
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'crashed') return;
    if (lastSettledRoundId.current === snap.roundId) return;
    lastSettledRoundId.current = snap.roundId;
    announcedCashouts.current = new Set();

    const me = snap.bettors.find((b) => b.playerId === identity.playerId);
    if (me) {
      const payout = BigInt(me.payoutCC);
      const bet = BigInt(me.betCC);
      if (payout > 0n) credit(payout);
      recordLavaStat({
        roundId: snap.roundId,
        betCC: me.betCC,
        payoutCC: me.payoutCC,
        multiplier: me.cashedOutAt ?? snap.crashPoint ?? 0,
        busted: me.cashedOutAt === null,
        endedAt: Date.now(),
      });
      recordWalletHistory({
        roundId: `lava-${snap.roundId}`,
        gameType: 'lava',
        caseName: 'Lava',
        wonSkinName:
          me.cashedOutAt !== null
            ? `${me.cashedOutAt.toFixed(2)}× bırakıldı`
            : `Patladı @ ${snap.crashPoint?.toFixed(2)}×`,
        wonSkinRarity: me.cashedOutAt !== null ? 'covert' : 'classified',
        wonSkinPriceCC: me.payoutCC,
        costCC: me.betCC,
        serverSeedHash: snap.serverSeedHash,
        clientSeed: `round-${snap.roundId}`,
        nonce: snap.nonce,
        rngRaw: '',
        endedAt: Date.now(),
      });
      if (payout > bet) {
        const net = payout - bet;
        toast.success(`Bıraktın · ${me.cashedOutAt?.toFixed(2)}×`, {
          description: `+${formatCC(net)} CC kazandın`,
        });
      } else if (me.cashedOutAt === null) {
        toast.error(`Patates patladı · ${snap.crashPoint?.toFixed(2)}×`, {
          description: `−${formatCC(bet)} CC`,
        });
      }
    }
  }, [snap, identity, credit, recordLavaStat, recordWalletHistory]);

  // Live-win toasts for OTHER players releasing big.
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'running') return;
    for (const bettor of snap.bettors) {
      if (bettor.playerId === identity.playerId) continue;
      if (bettor.cashedOutAt === null) continue;
      const key = `${snap.roundId}-${bettor.playerId}`;
      if (announcedCashouts.current.has(key)) continue;
      const net = BigInt(bettor.payoutCC) - BigInt(bettor.betCC);
      if (net < BIG_WIN_THRESHOLD_CC) continue;
      announcedCashouts.current.add(key);
      toast(`${bettor.username} bıraktı @ ${bettor.cashedOutAt.toFixed(2)}×`, {
        description: `+${formatCC(net)} CC`,
      });
    }
  }, [snap, identity]);

  const balance = BigInt(balanceCC);
  const me = useMemo(() => {
    if (snap === null || identity === null) return null;
    return snap.bettors.find((b) => b.playerId === identity.playerId) ?? null;
  }, [snap, identity]);

  const myAlreadyBet = me !== null;
  const myCashedOut = me?.cashedOutAt !== null && me !== null;
  const myActiveBetCC = me !== null ? BigInt(me.betCC) : 0n;
  const myAutoCashout = me?.autoCashout ?? null;

  const countdownMs = useMemo(() => {
    if (snap === null) return 0;
    const bettingMs = snap.timings?.bettingMs ?? 7000;
    const crashedMs = snap.timings?.crashedMs ?? 4000;
    if (snap.phase === 'betting') return bettingMs - (Date.now() - snap.phaseStartedAt);
    if (snap.phase === 'crashed') return crashedMs - (Date.now() - snap.phaseStartedAt);
    return 0;
  }, [snap, liveMultiplier]);

  const placeBet = useCallback(async () => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'betting') {
      setError('Bahis dönemi kapalı.');
      return;
    }
    if (myAlreadyBet) {
      setError('Bu round için zaten patatesi kaptın.');
      return;
    }
    const bet = parsePositiveBigInt(betInput);
    const auto = parseMultiplier(autoCashoutInput);
    if (bet === null) {
      setError('Geçerli bir bahis miktarı gir.');
      return;
    }
    if (bet < 10n) {
      setError('En düşük bahis 10 CC.');
      return;
    }
    if (bet > balance) {
      setError('Yetersiz bakiye.');
      return;
    }
    setError(null);
    const ok = debit(bet);
    if (!ok) {
      setError('Bakiye çekilemedi.');
      return;
    }
    try {
      const response = await fetch('/api/games/lava/bet', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          playerId: identity.playerId,
          username: identity.username,
          betCC: bet.toString(),
          autoCashout: auto ?? undefined,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Bahis reddedildi (${response.status})`);
      }
    } catch (err) {
      credit(bet);
      setError(err instanceof Error ? err.message : 'Bahis yerleştirilemedi.');
    }
  }, [snap, identity, betInput, autoCashoutInput, myAlreadyBet, balance, debit, credit]);

  const cashout = useCallback(async () => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'running') return;
    if (!myAlreadyBet || myCashedOut) return;
    setError(null);
    try {
      const response = await fetch('/api/games/lava/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playerId: identity.playerId }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Bırakma reddedildi.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bırakma başarısız.');
    }
  }, [snap, identity, myAlreadyBet, myCashedOut]);

  const historyItems: HistoryStripItem[] = useMemo(() => {
    if (snap === null) return [];
    return snap.history.map((h) => ({
      roundId: `r-${h.roundId}`,
      roundNumber: h.roundId,
      multiplier: h.crashPoint,
      busted: true,
    }));
  }, [snap]);

  const onHistorySelect = useCallback(
    (item: HistoryStripItem) => {
      const enriched: HistoryStripItem =
        snap !== null && snap.crashPoint !== null && snap.roundId === item.roundNumber
          ? {
              ...item,
              revealedServerSeed: snap.revealedServerSeed ?? undefined,
              serverSeedHash: snap.serverSeedHash,
              nonce: snap.nonce,
            }
          : item;
      setSelectedRound(enriched);
      setModalOpen(true);
    },
    [snap],
  );

  const phase: Phase = snap?.phase ?? 'betting';
  const crashPoint = snap?.phase === 'crashed' ? snap.crashPoint : null;
  const overlayMultiplier =
    phase === 'crashed' && crashPoint !== null
      ? crashPoint
      : phase === 'betting'
        ? 1.0
        : liveMultiplier;

  const totalPotCC = useMemo(() => {
    if (snap === null) return 0n;
    return snap.bettors.reduce((sum, b) => sum + BigInt(b.betCC), 0n);
  }, [snap]);

  const recentCrashes = useMemo(() => snap?.history.slice(0, 30) ?? [], [snap]);
  const lastCrash = recentCrashes.length > 0 ? (recentCrashes[0]?.crashPoint ?? null) : null;
  const highestRecent = recentCrashes.reduce((m, r) => Math.max(m, r.crashPoint), 0);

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
            <Flame className="mr-1 h-3 w-3" aria-hidden />
            Lava · Çılgın Patates · Beta
          </Badge>
          {snap !== null && (
            <details className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-1.5 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 text-[color:var(--color-label-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
                Provably Fair
              </summary>
              <dl className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Round:</dt>{' '}
                  <dd className="inline tabular-nums">#{snap.roundId}</dd>
                </div>
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Hash:</dt>{' '}
                  <dd className="inline break-all">{snap.serverSeedHash}</dd>
                </div>
                {snap.revealedServerSeed !== null && (
                  <div>
                    <dt className="inline text-[color:var(--color-label-tertiary)]">Reveal:</dt>{' '}
                    <dd className="inline break-all">{snap.revealedServerSeed}</dd>
                  </div>
                )}
              </dl>
            </details>
          )}
        </div>
      </div>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip rounds={historyItems} onSelect={onHistorySelect} />
      </Card>

      <StatsStrip
        roundId={snap?.roundId ?? 0}
        activePlayers={snap?.bettors.length ?? 0}
        totalPotCC={totalPotCC}
        lastCrash={lastCrash}
        highestRecent={highestRecent}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" padding="none" radius="xl" className="flex flex-col overflow-hidden">
          <div
            className={cn(
              'relative aspect-[16/9] w-full overflow-hidden bg-[color:var(--color-surface-tertiary)] transition-shadow',
              phase === 'crashed' && 'animate-pulse',
            )}
            style={{
              boxShadow:
                phase === 'running'
                  ? `inset 0 0 ${20 + Math.min(60, Math.log(Math.max(1, liveMultiplier)) * 30)}px rgba(255, 122, 24, ${Math.min(0.45, 0.08 + Math.log(Math.max(1, liveMultiplier)) * 0.12)})`
                  : phase === 'crashed'
                    ? 'inset 0 0 80px rgba(255, 59, 48, 0.45)'
                    : undefined,
            }}
          >
            <LavaChart
              elapsedSec={phase === 'running' ? elapsedSec : 0}
              multiplier={overlayMultiplier}
              phase={phase === 'betting' ? 'idle' : phase}
              crashPoint={crashPoint}
              autoCashout={phase === 'running' ? myAutoCashout : null}
            />
            <ChartOverlay
              phase={phase}
              multiplier={overlayMultiplier}
              myActiveBetCC={myActiveBetCC}
              myCashedOut={myCashedOut}
              me={me}
              countdownMs={countdownMs}
              bettorsCount={snap?.bettors.length ?? 0}
            />
          </div>

          <BetBar
            phase={phase}
            countdownMs={countdownMs}
            betInput={betInput}
            autoCashoutInput={autoCashoutInput}
            onBetChange={setBetInput}
            onAutoCashoutChange={setAutoCashoutInput}
            onBet={placeBet}
            onCashout={cashout}
            balance={balance}
            myActiveBetCC={myActiveBetCC}
            liveMultiplier={liveMultiplier}
            myAlreadyBet={myAlreadyBet}
            myCashedOut={myCashedOut}
            sessionReady={snap !== null && identity !== null}
          />

          {error !== null && (
            <div className="border-t border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
              {error}
            </div>
          )}
        </Card>

        <LiveBettorsPanel
          bettors={snap?.bettors ?? []}
          myPlayerId={identity?.playerId ?? null}
          className="max-h-[520px]"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <PersonalStats />
        <YouCard identity={identity} balance={balance} />
      </div>

      <RoundDetailModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        round={
          selectedRound === null
            ? null
            : {
                roundId: selectedRound.roundNumber,
                crashPoint: selectedRound.multiplier,
                revealedServerSeed: selectedRound.revealedServerSeed,
                serverSeedHash: selectedRound.serverSeedHash,
                nonce: selectedRound.nonce,
              }
        }
      />
    </section>
  );
}

function YouCard({ identity, balance }: { identity: LavaIdentity | null; balance: bigint }) {
  if (identity === null) return null;
  return (
    <Card variant="solid" padding="md" radius="lg" className="flex items-center gap-3">
      <Avatar seed={identity.playerId} name={identity.username} size={48} ring="accent" />
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold text-[color:var(--color-label-primary)]">
          {identity.username}
        </div>
        <div className="text-[12px] text-[color:var(--color-label-secondary)]">
          <Sparkles className="mr-1 inline h-3 w-3 text-[color:var(--color-accent)]" aria-hidden />
          Free Play oturumu
        </div>
      </div>
      <div className="text-right">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          Bakiye
        </div>
        <div className="text-[15px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(balance)} CC
        </div>
      </div>
    </Card>
  );
}

function ChartOverlay({
  phase,
  multiplier,
  myActiveBetCC,
  myCashedOut,
  me,
  countdownMs,
  bettorsCount,
}: {
  phase: Phase;
  multiplier: number;
  myActiveBetCC: bigint;
  myCashedOut: boolean;
  me: LiveBettor | null;
  countdownMs: number;
  bettorsCount: number;
}) {
  const color =
    phase === 'crashed'
      ? 'var(--color-system-red)'
      : phase === 'running'
        ? myCashedOut
          ? 'var(--color-system-green)'
          : 'var(--color-label-primary)'
        : 'var(--color-label-secondary)';

  const label =
    phase === 'crashed'
      ? 'PATLADI'
      : phase === 'running'
        ? myCashedOut
          ? `BIRAKTIN · ${me?.cashedOutAt?.toFixed(2)}×`
          : 'ISINIYOR'
        : 'BAHIS PENCERESI';

  const win =
    myActiveBetCC === 0n ? null : (myActiveBetCC * BigInt(Math.round(multiplier * 100))) / 100n;
  const seconds = Math.max(0, Math.ceil(countdownMs / 1000));

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
      <div
        className={cn(
          'text-[11px] font-semibold uppercase tracking-[0.3em] transition-colors',
          phase === 'crashed' && 'animate-pulse',
        )}
        style={{ color }}
      >
        {label}
      </div>
      <div
        className="mt-1 font-bold tabular-nums"
        style={{
          fontSize: 'clamp(56px, 9vw, 120px)',
          lineHeight: 1,
          color,
          textShadow: `0 0 80px ${color === 'var(--color-label-primary)' ? 'var(--color-system-orange)' : color}66`,
        }}
      >
        {multiplier.toFixed(2)}×
      </div>
      {phase === 'betting' && (
        <div className="mt-3 flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-3 py-1.5 text-[12px] backdrop-blur">
          <Users className="h-3.5 w-3.5 text-[color:var(--color-label-secondary)]" aria-hidden />
          <span className="text-[color:var(--color-label-secondary)]">{bettorsCount} oyuncu</span>
          <span className="text-[color:var(--color-label-tertiary)]">·</span>
          <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
            {seconds}s
          </span>
        </div>
      )}
      {phase === 'running' && myActiveBetCC > 0n && win !== null && !myCashedOut && (
        <div className="mt-3 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-3 py-1.5 text-[12px] backdrop-blur">
          <span className="text-[color:var(--color-label-tertiary)]">Bahis</span>{' '}
          <span className="font-medium tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(myActiveBetCC)} CC
          </span>
          <span className="mx-2 text-[color:var(--color-label-tertiary)]">·</span>
          <span className="font-semibold tabular-nums text-[color:var(--color-system-green)]">
            {formatCC(win)} CC
          </span>
        </div>
      )}
      {phase === 'crashed' && (
        <div className="mt-3 text-[12px] font-medium text-[color:var(--color-label-secondary)]">
          Sonraki round başlıyor…
        </div>
      )}
    </div>
  );
}

function parsePositiveBigInt(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  try {
    return BigInt(t);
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
