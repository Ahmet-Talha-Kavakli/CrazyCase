'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Flame, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  PLINKO_DEFAULT_RISK,
  PLINKO_DEFAULT_ROWS,
  PLINKO_MULTIPLIERS,
  plinkoTier,
  type PlinkoRisk,
  type PlinkoRows,
  type PlinkoStep,
} from '@crazycase/game-plinko';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/typography';
import { useWallet } from '@/lib/store';
import { usePlinkoStats, type PlinkoRoundStat } from '@/lib/plinko-stats';
import { formatCC } from '@/lib/format';
import { PlinkoBoard } from './plinko-board';
import { BetPanel, type PlinkoPhase } from './bet-panel';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface PlayResponse {
  roundId: string;
  sessionId: string;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
  revealedServerSeed: string;
  rngRaw: string;
  betCC: string;
  payoutCC: string;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  path: PlinkoStep[];
  bucketIndex: number;
  multiplier: number;
}

interface ActiveResult {
  roundId: string;
  betCC: bigint;
  payoutCC: bigint;
  multiplier: number;
  rows: PlinkoRows;
  risk: PlinkoRisk;
  path: PlinkoStep[];
  bucketIndex: number;
  nonce: number;
  clientSeed: string;
  revealedServerSeed: string;
  serverSeedHash: string;
  rngRaw: string;
}

const DEFAULT_BET = '100';
const ANIMATION_MS = 2600;

const TIER_COLOR: Record<ReturnType<typeof plinkoTier>, string> = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
};

export function PlinkoRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordPlinkoStat = usePlinkoStats((s) => s.recordRound);
  const history = usePlinkoStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [betInput, setBetInput] = useState(DEFAULT_BET);
  const [rows, setRows] = useState<PlinkoRows>(PLINKO_DEFAULT_ROWS);
  const [risk, setRisk] = useState<PlinkoRisk>(PLINKO_DEFAULT_RISK);
  const [phase, setPhase] = useState<PlinkoPhase>('idle');
  const [result, setResult] = useState<ActiveResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedRound, setSelectedRound] = useState<PlinkoRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const sessionRequested = useRef(false);
  const settledRef = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/plinko/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  const balance = BigInt(balanceCC);
  const sessionReady = session !== null;

  const drop = useCallback(async () => {
    if (session === null || busy) return;
    if (phase !== 'idle') return;
    setError(null);

    const bet = parsePositiveBigInt(betInput);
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

    setBusy(true);
    const debited = debit(bet);
    if (!debited) {
      setBusy(false);
      setError('Bakiye çekilemedi.');
      return;
    }

    try {
      const response = await fetch('/api/games/plinko/round/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          betCC: bet.toString(),
          rows,
          risk,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Round başlatılamadı (${response.status})`);
      }
      const data = (await response.json()) as PlayResponse;
      const payout = BigInt(data.payoutCC);
      setResult({
        roundId: data.roundId,
        betCC: bet,
        payoutCC: payout,
        multiplier: data.multiplier,
        rows: data.rows,
        risk: data.risk,
        path: data.path,
        bucketIndex: data.bucketIndex,
        nonce: data.nonce,
        clientSeed: data.clientSeed,
        revealedServerSeed: data.revealedServerSeed,
        serverSeedHash: data.serverSeedHash,
        rngRaw: data.rngRaw,
      });
      settledRef.current = false;
      setPhase('dropping');
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));
    } catch (err) {
      credit(bet);
      setError(err instanceof Error ? err.message : 'Round başlatılamadı.');
    } finally {
      setBusy(false);
    }
  }, [session, busy, phase, betInput, balance, rows, risk, debit, credit]);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setPhase('idle');
  }, []);

  const handleAnimationEnd = useCallback(() => {
    if (settledRef.current) return;
    if (result === null) return;
    settledRef.current = true;

    credit(result.payoutCC);
    const stat: PlinkoRoundStat = {
      roundId: result.roundId,
      betCC: result.betCC.toString(),
      payoutCC: result.payoutCC.toString(),
      multiplier: result.multiplier,
      rows: result.rows,
      risk: result.risk,
      path: result.path,
      bucketIndex: result.bucketIndex,
      serverSeedHash: result.serverSeedHash,
      revealedServerSeed: result.revealedServerSeed,
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      rngRaw: result.rngRaw,
      endedAt: Date.now(),
    };
    recordPlinkoStat(stat);
    recordWalletHistory({
      roundId: `plinko-${result.roundId}`,
      gameType: 'plinko',
      caseName: 'Plinko',
      wonSkinName: `${result.multiplier.toFixed(2)}× · Kova #${result.bucketIndex} · ${result.rows} sıra · ${result.risk}`,
      wonSkinRarity: result.payoutCC >= result.betCC ? 'covert' : 'consumer',
      wonSkinPriceCC: result.payoutCC.toString(),
      costCC: result.betCC.toString(),
      serverSeedHash: result.serverSeedHash,
      clientSeed: result.clientSeed,
      nonce: result.nonce,
      rngRaw: result.rngRaw,
      endedAt: Date.now(),
    });

    const net = result.payoutCC - result.betCC;
    if (net > 0n) {
      toast.success(`${result.multiplier.toFixed(2)}×`, {
        description: `+${formatCC(net)} CC kazandın`,
        icon: <Sparkles className="h-4 w-4 text-[color:var(--color-system-green)]" aria-hidden />,
      });
    } else if (net === 0n) {
      toast(`${result.multiplier.toFixed(2)}×`, {
        description: 'Başa baş çıktın',
      });
    } else {
      toast(`${result.multiplier.toFixed(2)}×`, {
        description: `${formatCC(net)} CC`,
        icon: <Flame className="h-4 w-4 text-[color:var(--color-system-orange)]" aria-hidden />,
      });
    }
    setPhase('landed');
  }, [result, credit, recordPlinkoStat, recordWalletHistory]);

  // Derived UI values
  const displayMultiplier = result !== null ? result.multiplier : 1.0;
  const overlayLabel =
    phase === 'dropping'
      ? 'DÜŞÜYOR'
      : phase === 'landed'
        ? result !== null && result.payoutCC > result.betCC
          ? 'KAZANDIN'
          : 'BİTTİ'
        : 'TOPU DÜŞÜR';
  const overlayColor =
    phase === 'landed' && result !== null
      ? TIER_COLOR[plinkoTier(result.multiplier)]
      : phase === 'dropping'
        ? 'var(--color-accent)'
        : 'var(--color-label-secondary)';

  const previewExtremes = useMemo(() => {
    const table = PLINKO_MULTIPLIERS[rows][risk];
    const edge = table[0] as number;
    const center = table[Math.floor(table.length / 2)] as number;
    return { edge, center };
  }, [rows, risk]);

  const potentialEdgePayoutCC = useMemo(() => {
    const bet = parsePositiveBigInt(betInput) ?? 0n;
    return (bet * BigInt(Math.round(previewExtremes.edge * 100))) / 100n;
  }, [betInput, previewExtremes.edge]);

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
            Plinko · Solo · Beta
          </Badge>
          {session !== null && (
            <details className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-1.5 text-xs">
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
                  <dd className="inline tabular-nums">{session.nonce}</dd>
                </div>
              </dl>
            </details>
          )}
        </div>
      </div>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip
          rounds={history.slice(0, 30)}
          onSelect={(r) => {
            setSelectedRound(r);
            setModalOpen(true);
          }}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" padding="none" radius="xl" className="flex flex-col overflow-hidden">
          <div className="grid gap-4 p-4 sm:p-6 md:grid-cols-[1fr_200px] md:items-center">
            <div className="mx-auto w-full max-w-[640px]">
              <PlinkoBoard
                rows={rows}
                risk={risk}
                path={phase !== 'idle' && result !== null ? result.path : null}
                bucketIndex={phase === 'landed' && result !== null ? result.bucketIndex : null}
                phase={phase}
                durationMs={ANIMATION_MS}
                onAnimationEnd={handleAnimationEnd}
              />
            </div>

            <div className="flex flex-col items-center justify-center gap-1 text-center md:items-start md:text-left">
              <div
                className="text-[10px] font-semibold uppercase tracking-[0.3em]"
                style={{ color: overlayColor }}
              >
                {overlayLabel}
              </div>
              <div
                key={`${phase}-${displayMultiplier}`}
                className="font-bold tabular-nums"
                style={{
                  fontSize: 'clamp(40px, 7vw, 64px)',
                  lineHeight: 1,
                  color: overlayColor,
                  textShadow: `0 0 60px ${overlayColor}44`,
                }}
              >
                {phase === 'landed' && result !== null
                  ? `${result.multiplier.toFixed(2)}×`
                  : `${previewExtremes.edge}×`}
              </div>
              {phase === 'idle' && (
                <div className="mt-2 text-[12px] text-[color:var(--color-label-tertiary)]">
                  Edge: {previewExtremes.edge}× · Merkez: {previewExtremes.center}×
                </div>
              )}
              {phase === 'idle' && potentialEdgePayoutCC > 0n && (
                <div className="mt-1 text-[11px] text-[color:var(--color-label-tertiary)]">
                  Maks olası: <span className="font-semibold text-[color:var(--color-label-primary)]">{formatCC(potentialEdgePayoutCC)} CC</span>
                </div>
              )}
              {phase === 'dropping' && result !== null && (
                <div className="mt-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-1.5 text-[12px]">
                  <span className="text-[color:var(--color-label-tertiary)]">Bahis</span>{' '}
                  <span className="font-medium tabular-nums text-[color:var(--color-label-primary)]">
                    {formatCC(result.betCC)} CC
                  </span>
                </div>
              )}
              {phase === 'landed' && result !== null && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12px]" style={{ color: overlayColor }}>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />
                  <span>
                    Kova #{result.bucketIndex} · {formatCC(result.payoutCC)} CC
                  </span>
                </div>
              )}
            </div>
          </div>

          <BetPanel
            phase={phase}
            betInput={betInput}
            rows={rows}
            risk={risk}
            onBetChange={setBetInput}
            onRowsChange={setRows}
            onRiskChange={setRisk}
            onDrop={drop}
            onReset={reset}
            balance={balance}
            sessionReady={sessionReady}
          />

          {error !== null && (
            <div className="border-t border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
              {error}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <BalanceCard balance={balance} />
          <PersonalStats />
        </div>
      </div>

      <RoundDetailModal open={modalOpen} onOpenChange={setModalOpen} round={selectedRound} />
    </section>
  );
}

function BalanceCard({ balance }: { balance: bigint }) {
  return (
    <Card variant="solid" padding="md" radius="lg">
      <Heading level="headline" as="h3" className="mb-2">
        Bakiye
      </Heading>
      <div className="text-[24px] font-bold tabular-nums text-[color:var(--color-label-primary)]">
        {formatCC(balance)}
        <span className="ml-2 text-[12px] font-medium text-[color:var(--color-label-tertiary)]">CC</span>
      </div>
      <div className="mt-1 text-[11px] text-[color:var(--color-label-tertiary)]">
        Free Play oturumu · bakiye lokal olarak saklanır
      </div>
    </Card>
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
