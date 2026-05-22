'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { multiplierAt } from '@crazycase/game-crash';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/layout/page-header';
import { useWallet } from '@/lib/store';
import { ccToUsd, formatCC } from '@/lib/format';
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

interface HistoryItem {
  roundId: string;
  multiplier: number;
  busted: boolean;
  payoutCC: bigint;
  netCC: bigint;
  endedAt: number;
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
  const [liveMultiplier, setLiveMultiplier] = useState(1.0);
  const [lastResult, setLastResult] = useState<CashoutResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const sessionRequested = useRef(false);
  const rafRef = useRef<number | null>(null);
  const finalizing = useRef(false);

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

  const balance = BigInt(balanceCC);
  const parsedBet = useMemo(() => parseBet(betInput), [betInput]);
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
      const data = (await response.json()) as CashoutResult;
      if (!response.ok) {
        setError('error' in data ? String((data as unknown as { error?: string }).error) : 'Cashout failed.');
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
      const data = (await response.json()) as CashoutResult;
      if (response.ok) handleSettlement(data);
    } catch {
      // ignore; next tick will retry
      finalizing.current = false;
    }
  }, [session, round, phase]);

  const handleSettlement = useCallback(
    (result: CashoutResult) => {
      const finalMultiplier = result.busted ? result.crashPoint : result.cashoutMultiplier ?? result.crashPoint;
      setLiveMultiplier(finalMultiplier);
      setLastResult(result);
      setPhase('crashed');

      const payout = BigInt(result.payoutCC);
      if (payout > 0n) credit(payout);

      const net = payout - activeBetCC;
      const historyItem: HistoryItem = {
        roundId: result.roundId,
        multiplier: result.crashPoint,
        busted: result.busted,
        payoutCC: payout,
        netCC: net,
        endedAt: Date.now(),
      };
      setHistory((prev) => [historyItem, ...prev].slice(0, 30));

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

      const t = setTimeout(() => {
        setPhase('idle');
        setRound(null);
        setActiveBetCC(0n);
        setActiveAutoCashout(null);
        setLiveMultiplier(1.0);
        finalizing.current = false;
      }, 2400);
      return () => clearTimeout(t);
    },
    [activeBetCC, credit, recordHistory, session, round],
  );

  useEffect(() => {
    if (phase !== 'running' || round === null) return;

    const tick = () => {
      const elapsed = (Date.now() - round.startedAt) / 1000;
      const m = multiplierAt(elapsed);
      setLiveMultiplier(m);

      // Soft auto-finalize when no cashout and multiplier seems unreasonable.
      // The server holds the actual crashPoint; we just nudge it to reveal once
      // we have visibly run past a safety horizon (60s ≈ 36×).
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

  // Auto-cashout enforcement: when liveMultiplier crosses the target, call cashout.
  useEffect(() => {
    if (phase !== 'running' || activeAutoCashout === null) return;
    if (liveMultiplier >= activeAutoCashout) {
      void cashout();
    }
  }, [phase, liveMultiplier, activeAutoCashout, cashout]);

  const phaseColor = useMemo(() => {
    if (phase === 'crashed' && lastResult?.busted) return 'var(--color-system-red)';
    if (phase === 'crashed' && !lastResult?.busted) return 'var(--color-system-green)';
    if (phase === 'running') return 'var(--color-accent)';
    return 'var(--color-label-secondary)';
  }, [phase, lastResult]);

  const winProjection = useMemo(() => {
    if (activeBetCC === 0n || phase !== 'running') return null;
    const win = (activeBetCC * BigInt(Math.round(liveMultiplier * 100))) / 100n;
    return win;
  }, [activeBetCC, liveMultiplier, phase]);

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
        description="Multiplier 1.00× → ∞. Patlamadan çekil, kazancın CC olarak hesabına yazılır."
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

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" radius="xl" padding="none" className="overflow-hidden">
          <MultiplierDisplay
            phase={phase}
            multiplier={liveMultiplier}
            color={phaseColor}
            lastResult={lastResult}
            winProjection={winProjection}
            activeBetCC={activeBetCC}
          />

          <div className="grid grid-cols-1 gap-3 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]/50 p-4 md:grid-cols-[1fr_1fr_auto]">
            <FieldBet
              label="Bahis"
              suffix="CC"
              value={betInput}
              onChange={setBetInput}
              disabled={phase !== 'idle'}
              quickFractions={['/2', '×2', 'max']}
              onQuick={(action) => {
                const current = parsedBet ?? 0n;
                if (action === '/2') setBetInput((current / 2n).toString());
                else if (action === '×2') {
                  const candidate = current === 0n ? 100n : current * 2n;
                  setBetInput((candidate > balance ? balance : candidate).toString());
                } else if (action === 'max') setBetInput(balance.toString());
              }}
            />
            <FieldBet
              label="Otomatik çekiş"
              suffix="×"
              value={autoCashoutInput}
              onChange={setAutoCashoutInput}
              disabled={phase !== 'idle'}
              quickFractions={['1.5', '2', '5', '10']}
              onQuick={(action) => setAutoCashoutInput(action)}
            />
            {phase === 'idle' ? (
              <Button
                size="xl"
                onClick={startRound}
                disabled={session === null}
                leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}
                className="md:self-end"
              >
                Bahsi yerleştir
              </Button>
            ) : phase === 'running' ? (
              <Button
                size="xl"
                variant="danger"
                onClick={cashout}
                leftIcon={<TrendingUp className="h-4 w-4" aria-hidden />}
                className="md:self-end"
              >
                Çekil · {liveMultiplier.toFixed(2)}×
              </Button>
            ) : (
              <Button size="xl" variant="secondary" disabled className="md:self-end">
                {lastResult?.busted ? 'Patladı' : 'Bitti'}
              </Button>
            )}
          </div>

          {error !== null && (
            <div className="border-t border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
              {error}
            </div>
          )}
        </Card>

        <Card variant="solid" padding="md" radius="lg">
          <div className="mb-3 flex items-center justify-between">
            <Heading level="headline" as="h3">
              Son round'lar
            </Heading>
            <Text variant="caption" as="span">
              {history.length}
            </Text>
          </div>
          {history.length === 0 ? (
            <Text variant="footnote" className="py-6 text-center">
              Henüz round yok.
            </Text>
          ) : (
            <ul className="space-y-2">
              {history.map((h) => (
                <HistoryRow key={h.roundId} item={h} />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </section>
  );
}

function MultiplierDisplay({
  phase,
  multiplier,
  color,
  lastResult,
  winProjection,
  activeBetCC,
}: {
  phase: Phase;
  multiplier: number;
  color: string;
  lastResult: CashoutResult | null;
  winProjection: bigint | null;
  activeBetCC: bigint;
}) {
  const label =
    phase === 'crashed' && lastResult?.busted
      ? 'PATLADI'
      : phase === 'crashed' && !lastResult?.busted
        ? `ÇEKİLDİN @ ${lastResult?.cashoutMultiplier?.toFixed(2)}×`
        : phase === 'running'
          ? 'AKTIVE'
          : 'HAZIR';

  return (
    <div
      className={cn(
        'relative flex h-[360px] flex-col items-center justify-center overflow-hidden',
        phase === 'crashed' && lastResult?.busted && 'animate-pulse',
      )}
      style={{
        background: `radial-gradient(circle at 50% 50%, ${color}22, transparent 70%), var(--color-surface-tertiary)`,
      }}
    >
      <Text variant="caption" as="span" className="uppercase tracking-[0.3em]" style={{ color }}>
        {label}
      </Text>
      <div
        className="font-bold tabular-nums"
        style={{
          fontSize: 'clamp(64px, 14vw, 144px)',
          lineHeight: 1,
          color,
          textShadow: `0 0 64px ${color}66`,
        }}
      >
        {multiplier.toFixed(2)}×
      </div>
      {phase === 'running' && activeBetCC > 0n && winProjection !== null && (
        <Text variant="footnote" className="mt-4 text-[color:var(--color-label-secondary)]">
          {formatCC(activeBetCC)} CC · şu an{' '}
          <span className="font-semibold text-[color:var(--color-label-primary)]">
            {formatCC(winProjection)} CC
          </span>
        </Text>
      )}
      {phase === 'crashed' && lastResult !== null && !lastResult.busted && (
        <Text variant="footnote" className="mt-4 text-[color:var(--color-system-green)]">
          +{formatCC(BigInt(lastResult.payoutCC) - activeBetCC)} CC
        </Text>
      )}
      {phase === 'crashed' && lastResult !== null && lastResult.busted && (
        <Text variant="footnote" className="mt-4 text-[color:var(--color-system-red)]">
          −{formatCC(activeBetCC)} CC
        </Text>
      )}
    </div>
  );
}

function FieldBet({
  label,
  suffix,
  value,
  onChange,
  disabled,
  quickFractions,
  onQuick,
}: {
  label: string;
  suffix: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  quickFractions: readonly string[];
  onQuick: (action: string) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </label>
      <div className="flex items-center gap-2 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2">
        <input
          type="text"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="min-w-0 flex-1 bg-transparent text-[15px] tabular-nums outline-none disabled:opacity-50"
        />
        <span className="text-[12px] text-[color:var(--color-label-tertiary)]">{suffix}</span>
      </div>
      <div className="flex gap-1.5">
        {quickFractions.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => onQuick(q)}
            disabled={disabled}
            className="rounded-[--radius-xs] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2 py-0.5 text-[11px] text-[color:var(--color-label-secondary)] transition hover:bg-[color:var(--color-surface-primary)] hover:text-[color:var(--color-label-primary)] disabled:opacity-40"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function HistoryRow({ item }: { item: HistoryItem }) {
  const color = multiplierColor(item.multiplier);
  return (
    <li
      className="flex items-center justify-between rounded-[--radius-sm] border bg-[color:var(--color-surface-tertiary)] px-3 py-2"
      style={{ borderColor: `${color}33` }}
    >
      <span className="font-semibold tabular-nums" style={{ color }}>
        {item.multiplier.toFixed(2)}×
      </span>
      <div className="text-right">
        {item.busted ? (
          <Text variant="footnote" as="span" className="text-[color:var(--color-system-red)]">
            −{formatCC(item.netCC * -1n)} CC
          </Text>
        ) : (
          <Text variant="footnote" as="span" className="text-[color:var(--color-system-green)]">
            +{formatCC(item.netCC)} CC
          </Text>
        )}
        <Text variant="caption" as="span" className="block tabular-nums">
          {ccToUsd(item.payoutCC)}
        </Text>
      </div>
    </li>
  );
}

function multiplierColor(m: number): string {
  if (m < 1.5) return '#ff3b30';
  if (m < 2) return '#ff9500';
  if (m < 5) return '#ffcc00';
  if (m < 10) return '#34c759';
  return '#0a84ff';
}

function parseBet(input: string): bigint | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

function parseMultiplier(input: string): number | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  const v = parseFloat(trimmed);
  if (!Number.isFinite(v) || v < 1.01) return null;
  return Math.floor(v * 100) / 100;
}
