'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { multiplierAt } from '@crazycase/game-crash';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/layout/page-header';
import { useWallet } from '@/lib/store';
import { formatCC } from '@/lib/format';
import { CrashChart } from './crash-chart';
import { HistoryStrip, type HistoryStripItem } from './history-strip';
import { BetPanel } from './bet-panel';
import { cn } from '@crazycase/ui/lib/cn';

type Phase = 'idle' | 'running' | 'crashed';

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface StartResult {
  roundId: string;
  startedAt: number;
  nonce: number;
  serverSeedHash: string;
}

interface CashoutResult {
  roundId: string;
  settled: true;
  busted: boolean;
  cashoutMultiplier: number | null;
  payoutCC: string;
  crashPoint: number;
  rngRaw: string;
}

const MIN_BET = 10n;

export function CrashRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordHistory = useWallet((s) => s.recordHistory);

  const [session, setSession] = useState<Session | null>(null);
  const [betInput, setBetInput] = useState('100');
  const [autoCashoutInput, setAutoCashoutInput] = useState('2.00');
  const [phase, setPhase] = useState<Phase>('idle');
  const [round, setRound] = useState<StartResult | null>(null);
  const [activeBetCC, setActiveBetCC] = useState<bigint>(0n);
  const [activeAutoCashout, setActiveAutoCashout] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveMultiplier, setLiveMultiplier] = useState(1.0);
  const [lastResult, setLastResult] = useState<CashoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryStripItem[]>([]);

  const sessionRequested = useRef(false);
  const rafRef = useRef<number | null>(null);
  const finalizing = useRef(false);
  const transitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/crash/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı.'));
  }, []);

  useEffect(() => {
    return () => {
      if (transitionTimer.current !== null) clearTimeout(transitionTimer.current);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const balance = BigInt(balanceCC);
  const parsedBet = useMemo(() => parsePositiveBigInt(betInput), [betInput]);
  const parsedAutoCashout = useMemo(() => parseMultiplier(autoCashoutInput), [autoCashoutInput]);

  const startRound = useCallback(async () => {
    if (session === null || phase !== 'idle') return;
    setError(null);
    setLastResult(null);

    if (parsedBet === null) {
      setError('Geçerli bir bahis miktarı gir.');
      return;
    }
    if (parsedBet < MIN_BET) {
      setError(`En düşük bahis ${MIN_BET} CC.`);
      return;
    }
    if (parsedBet > balance) {
      setError('Yetersiz bakiye.');
      return;
    }

    const ok = debit(parsedBet);
    if (!ok) {
      setError('Bakiye çekilemedi.');
      return;
    }

    try {
      const response = await fetch('/api/games/crash/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          betCC: parsedBet.toString(),
          autoCashout: parsedAutoCashout ?? undefined,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Round start failed (${response.status})`);
      }
      const data = (await response.json()) as StartResult;
      setRound(data);
      setActiveBetCC(parsedBet);
      setActiveAutoCashout(parsedAutoCashout ?? null);
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));
      setPhase('running');
      setElapsedSec(0);
      setLiveMultiplier(1.0);
      finalizing.current = false;
    } catch (err) {
      credit(parsedBet);
      setError(err instanceof Error ? err.message : 'Round açılamadı.');
    }
  }, [session, phase, parsedBet, parsedAutoCashout, balance, debit, credit]);

  const cashout = useCallback(async () => {
    if (session === null || round === null || phase !== 'running') return;
    try {
      const response = await fetch('/api/games/crash/round/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.sessionId, roundId: round.roundId }),
      });
      const data = (await response.json()) as CashoutResult & { error?: string };
      if (!response.ok) {
        setError(data.error ?? 'Cashout failed.');
        return;
      }
      handleSettlement(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout failed.');
    }
  }, [session, round, phase]);

  const finalizeIfDue = useCallback(async () => {
    if (session === null || round === null || phase !== 'running' || finalizing.current) return;
    finalizing.current = true;
    try {
      const response = await fetch('/api/games/crash/round/finalize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.sessionId, roundId: round.roundId }),
      });
      const data = (await response.json()) as CashoutResult & { error?: string };
      if (response.ok) handleSettlement(data);
    } catch {
      finalizing.current = false;
    }
  }, [session, round, phase]);

  const handleSettlement = useCallback(
    (result: CashoutResult) => {
      const finalMultiplier = result.busted
        ? result.crashPoint
        : (result.cashoutMultiplier ?? result.crashPoint);
      setLiveMultiplier(finalMultiplier);
      setLastResult(result);
      setPhase('crashed');

      const payout = BigInt(result.payoutCC);
      if (payout > 0n) credit(payout);

      const historyItem: HistoryStripItem = {
        roundId: result.roundId,
        multiplier: result.crashPoint,
        busted: result.busted,
      };
      setHistory((prev) => [historyItem, ...prev].slice(0, 60));

      recordHistory({
        roundId: result.roundId,
        gameType: 'crash',
        caseName: 'Crash',
        wonSkinName: result.busted ? 'Bust' : `${result.cashoutMultiplier?.toFixed(2)}×`,
        wonSkinRarity: result.busted ? 'classified' : 'covert',
        wonSkinPriceCC: payout.toString(),
        costCC: activeBetCC.toString(),
        serverSeedHash: session?.serverSeedHash ?? '',
        clientSeed: session?.sessionId ?? '',
        nonce: round?.nonce ?? 0,
        rngRaw: result.rngRaw,
        endedAt: Date.now(),
      });

      if (transitionTimer.current !== null) clearTimeout(transitionTimer.current);
      transitionTimer.current = setTimeout(() => {
        setPhase('idle');
        setRound(null);
        setActiveBetCC(0n);
        setActiveAutoCashout(null);
        setElapsedSec(0);
        setLiveMultiplier(1.0);
        finalizing.current = false;
      }, 2800);
    },
    [activeBetCC, credit, recordHistory, session, round],
  );

  useEffect(() => {
    if (phase !== 'running' || round === null) return;

    const tick = () => {
      const elapsed = (Date.now() - round.startedAt) / 1000;
      const m = multiplierAt(elapsed);
      setElapsedSec(elapsed);
      setLiveMultiplier(m);
      if (elapsed > 60) {
        void finalizeIfDue();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [phase, round, finalizeIfDue]);

  useEffect(() => {
    if (phase !== 'running' || activeAutoCashout === null) return;
    if (liveMultiplier >= activeAutoCashout) {
      void cashout();
    }
  }, [phase, liveMultiplier, activeAutoCashout, cashout]);

  return (
    <section className="space-y-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Tüm oyunlar
      </Link>

      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            Crash · Beta
          </Badge>
        }
        title="Crash"
        description="Roket havalanır, multiplier büyür. Patlamadan çekilirsen kazanırsın."
        actions={
          session !== null && (
            <details className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 text-[color:var(--color-label-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
                Provably Fair
              </summary>
              <dl className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Hash:</dt>{' '}
                  <dd className="inline break-all">{session.serverSeedHash}</dd>
                </div>
                <div>
                  <dt className="inline text-[color:var(--color-label-tertiary)]">Nonce:</dt>{' '}
                  <dd className="inline">{session.nonce}</dd>
                </div>
              </dl>
            </details>
          )
        }
      />

      <Card variant="solid" padding="md" radius="lg">
        <div className="mb-2 flex items-center justify-between gap-3">
          <Text variant="caption" as="span" className="uppercase tracking-wider">
            Son round'lar
          </Text>
          <Text variant="caption" as="span">
            {history.length}
          </Text>
        </div>
        <HistoryStrip rounds={history} />
      </Card>

      <Card variant="glass" radius="xl" padding="none" className="relative overflow-hidden">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[color:var(--color-surface-tertiary)]">
          <CrashChart
            elapsedSec={elapsedSec}
            multiplier={liveMultiplier}
            phase={phase}
            crashPoint={phase === 'crashed' ? (lastResult?.crashPoint ?? null) : null}
            autoCashout={phase === 'running' ? activeAutoCashout : null}
          />
          <MultiplierOverlay
            phase={phase}
            multiplier={liveMultiplier}
            activeBetCC={activeBetCC}
            lastResult={lastResult}
          />
        </div>

        <BetPanel
          phase={phase}
          betInput={betInput}
          autoCashoutInput={autoCashoutInput}
          onBetChange={setBetInput}
          onAutoCashoutChange={setAutoCashoutInput}
          onStart={startRound}
          onCashout={cashout}
          liveMultiplier={liveMultiplier}
          activeBetCC={activeBetCC}
          balance={balance}
          sessionReady={session !== null}
        />

        {error !== null && (
          <div className="border-t border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
            {error}
          </div>
        )}
      </Card>

      <StatsRow history={history} balance={balance} />
    </section>
  );
}

function MultiplierOverlay({
  phase,
  multiplier,
  activeBetCC,
  lastResult,
}: {
  phase: Phase;
  multiplier: number;
  activeBetCC: bigint;
  lastResult: CashoutResult | null;
}) {
  const color =
    phase === 'crashed' && lastResult?.busted
      ? 'var(--color-system-red)'
      : phase === 'crashed' && !lastResult?.busted
        ? 'var(--color-system-green)'
        : phase === 'running'
          ? 'var(--color-label-primary)'
          : 'var(--color-label-secondary)';

  const label =
    phase === 'crashed' && lastResult?.busted
      ? 'PATLADI'
      : phase === 'crashed' && !lastResult?.busted
        ? `ÇEKILDIN · ${lastResult?.cashoutMultiplier?.toFixed(2)}×`
        : phase === 'running'
          ? 'AKTIVE'
          : 'BEKLEMEDE';

  const win =
    activeBetCC === 0n
      ? null
      : (activeBetCC * BigInt(Math.round(multiplier * 100))) / 100n;

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <div
        className={cn(
          'text-[11px] font-semibold uppercase tracking-[0.3em] transition-colors',
          phase === 'crashed' && lastResult?.busted && 'animate-pulse',
        )}
        style={{ color }}
      >
        {label}
      </div>
      <div
        className="mt-1 font-bold tabular-nums"
        style={{
          fontSize: 'clamp(72px, 12vw, 160px)',
          lineHeight: 1,
          color,
          textShadow: `0 0 80px ${color === 'var(--color-label-primary)' ? 'var(--color-accent)' : color}66`,
        }}
      >
        {multiplier.toFixed(2)}×
      </div>
      {phase === 'running' && activeBetCC > 0n && win !== null && (
        <div className="mt-3 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)] px-3 py-1.5 text-[12px] backdrop-blur">
          <span className="text-[color:var(--color-label-tertiary)]">Bahis</span>{' '}
          <span className="font-medium text-[color:var(--color-label-primary)]">
            {formatCC(activeBetCC)} CC
          </span>
          <span className="mx-2 text-[color:var(--color-label-tertiary)]">·</span>
          <span className="text-[color:var(--color-label-tertiary)]">Şu an</span>{' '}
          <span className="font-semibold text-[color:var(--color-system-green)]">
            {formatCC(win)} CC
          </span>
        </div>
      )}
      {phase === 'crashed' && lastResult !== null && (
        <div className="mt-3 text-[14px] font-semibold tabular-nums" style={{ color }}>
          {lastResult.busted
            ? `−${formatCC(activeBetCC)} CC`
            : `+${formatCC(BigInt(lastResult.payoutCC) - activeBetCC)} CC`}
        </div>
      )}
    </div>
  );
}

function StatsRow({ history, balance }: { history: HistoryStripItem[]; balance: bigint }) {
  const stats = useMemo(() => {
    const rounds = history.length;
    const wins = history.filter((h) => !h.busted).length;
    const losses = rounds - wins;
    const winRate = rounds > 0 ? (wins / rounds) * 100 : 0;
    const maxMultiplier = history.reduce((max, h) => Math.max(max, h.multiplier), 0);
    return { rounds, wins, losses, winRate, maxMultiplier };
  }, [history]);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <StatCard label="Bakiye" value={`${formatCC(balance)} CC`} accent />
      <StatCard label="Round" value={stats.rounds.toString()} />
      <StatCard
        label="Kazanma oranı"
        value={stats.rounds > 0 ? `${stats.winRate.toFixed(0)}%` : '—'}
        accent={stats.winRate >= 50}
      />
      <StatCard
        label="Bu seans en yüksek"
        value={stats.maxMultiplier > 0 ? `${stats.maxMultiplier.toFixed(2)}×` : '—'}
      />
    </div>
  );
}

function StatCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 text-[18px] font-semibold tabular-nums',
          accent === true ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]',
        )}
      >
        {value}
      </div>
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
