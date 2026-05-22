'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck, Users } from 'lucide-react';
import Link from 'next/link';
import { multiplierAt } from '@crazycase/game-crash';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useWallet } from '@/lib/store';
import { formatCC } from '@/lib/format';
import { getOrCreateCrashIdentity, type CrashIdentity } from '@/lib/crash-identity';
import { CrashChart } from './crash-chart';
import { HistoryStrip, type HistoryStripItem } from './history-strip';
import { BetBar } from './bet-bar';
import { LiveBettorsPanel, type LiveBettor } from './live-bettors';
import type { Phase } from '@/lib/crash-room';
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

export function CrashRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordHistory = useWallet((s) => s.recordHistory);

  const [identity, setIdentity] = useState<CrashIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [betInput, setBetInput] = useState('100');
  const [autoCashoutInput, setAutoCashoutInput] = useState('2.00');
  const [error, setError] = useState<string | null>(null);
  const [liveMultiplier, setLiveMultiplier] = useState(1.0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const rafRef = useRef<number | null>(null);
  const lastSettledRoundId = useRef<number | null>(null);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    setIdentity(getOrCreateCrashIdentity());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      try {
        const response = await fetch('/api/games/crash/state');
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
      setLiveMultiplier(multiplierAt(elapsed));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [snap]);

  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'crashed') return;
    if (lastSettledRoundId.current === snap.roundId) return;
    lastSettledRoundId.current = snap.roundId;

    const me = snap.bettors.find((b) => b.playerId === identity.playerId);
    if (me) {
      const payout = BigInt(me.payoutCC);
      if (payout > 0n) credit(payout);
      recordHistory({
        roundId: `crash-${snap.roundId}`,
        gameType: 'crash',
        caseName: 'Crash',
        wonSkinName:
          me.cashedOutAt !== null
            ? `${me.cashedOutAt.toFixed(2)}× cashed`
            : `Bust @ ${snap.crashPoint?.toFixed(2)}×`,
        wonSkinRarity: me.cashedOutAt !== null ? 'covert' : 'classified',
        wonSkinPriceCC: me.payoutCC,
        costCC: me.betCC,
        serverSeedHash: snap.serverSeedHash,
        clientSeed: `round-${snap.roundId}`,
        nonce: snap.nonce,
        rngRaw: '',
        endedAt: Date.now(),
      });
    }
  }, [snap, identity, credit, recordHistory]);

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
      setError('Bu round için zaten bahis yerleştirdin.');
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
      const response = await fetch('/api/games/crash/bet', {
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
      // Next /state poll (≤600ms) brings the canonical snapshot; we don't
      // splice the bet response into local state to avoid losing fields like
      // `timings` that only the /state endpoint includes.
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
      const response = await fetch('/api/games/crash/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playerId: identity.playerId }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Cashout reddedildi.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout başarısız.');
    }
  }, [snap, identity, myAlreadyBet, myCashedOut]);

  const historyItems: HistoryStripItem[] = useMemo(() => {
    if (snap === null) return [];
    return snap.history.map((h) => ({
      roundId: `r-${h.roundId}`,
      multiplier: h.crashPoint,
      busted: true,
    }));
  }, [snap]);

  const phase: Phase = snap?.phase ?? 'betting';
  const crashPoint = snap?.phase === 'crashed' ? snap.crashPoint : null;
  const overlayMultiplier =
    phase === 'crashed' && crashPoint !== null ? crashPoint : phase === 'betting' ? 1.0 : liveMultiplier;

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
            Crash · Multiplayer · Beta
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
        <HistoryStrip rounds={historyItems} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" padding="none" radius="xl" className="flex flex-col overflow-hidden">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[color:var(--color-surface-tertiary)]">
            <CrashChart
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

        <LiveBettorsPanel bettors={snap?.bettors ?? []} myPlayerId={identity?.playerId ?? null} />
      </div>
    </section>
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
          ? `ÇEKILDIN · ${me?.cashedOutAt?.toFixed(2)}×`
          : 'AKTIVE'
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
          textShadow: `0 0 80px ${color === 'var(--color-label-primary)' ? 'var(--color-accent)' : color}66`,
        }}
      >
        {multiplier.toFixed(2)}×
      </div>
      {phase === 'betting' && (
        <div className="mt-3 flex items-center gap-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-3 py-1.5 text-[12px] backdrop-blur">
          <Users className="h-3.5 w-3.5 text-[color:var(--color-label-secondary)]" aria-hidden />
          <span className="text-[color:var(--color-label-secondary)]">{bettorsCount} oyuncu</span>
          <span className="text-[color:var(--color-label-tertiary)]">·</span>
          <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">{seconds}s</span>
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
