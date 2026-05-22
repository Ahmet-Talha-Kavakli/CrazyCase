'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import type { SlotSymbol, WinGroup } from '@crazycase/game-slot';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/layout/page-header';
import { useWallet } from '@/lib/store';
import { useSlotStats, type SlotRoundStat } from '@/lib/slot-stats';
import { formatCC } from '@/lib/format';
import { SlotGrid } from './slot-grid';
import { BetPanel, type SlotPhase } from './bet-panel';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface SpinResult {
  roundId: string;
  nonce: number;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  rngRaw: string;
  totalMultiplier: number;
  payoutCC: string;
  grid: SlotSymbol[][];
  wins: WinGroup[];
}

const MIN_BET = 10n;
const SPIN_MS = 1600;

export function SlotRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordSlotStat = useSlotStats((s) => s.recordRound);
  const rounds = useSlotStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<SlotPhase>('idle');
  const [betInput, setBetInput] = useState('100');
  const [lastSpin, setLastSpin] = useState<SpinResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState<SlotRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [autoSpinRemaining, setAutoSpinRemaining] = useState(0);
  const autoSpinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/slot/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı.'));
  }, []);

  useEffect(() => {
    return () => {
      if (autoSpinTimer.current !== null) clearTimeout(autoSpinTimer.current);
    };
  }, []);

  const balance = BigInt(balanceCC);

  const performSpin = useCallback(async () => {
    if (session === null || phase === 'spinning') return;
    setError(null);

    const trimmed = betInput.trim();
    if (!/^\d+$/.test(trimmed)) {
      setError('Geçerli bir bahis miktarı gir.');
      return false;
    }
    const bet = BigInt(trimmed);
    if (bet < MIN_BET) {
      setError(`En düşük bahis ${MIN_BET} CC.`);
      return false;
    }
    if (bet > balance) {
      setError('Yetersiz bakiye.');
      return false;
    }

    const ok = debit(bet);
    if (!ok) {
      setError('Bakiye çekilemedi.');
      return false;
    }

    setPhase('spinning');
    setLastSpin(null);

    try {
      const response = await fetch('/api/games/slot/round/spin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.sessionId, betCC: bet.toString() }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Spin reddedildi (${response.status})`);
      }
      const data = (await response.json()) as SpinResult;
      setLastSpin(data);
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));

      const payout = BigInt(data.payoutCC);
      if (payout > 0n) credit(payout);

      const round: SlotRoundStat = {
        roundId: data.roundId,
        betCC: bet.toString(),
        payoutCC: data.payoutCC,
        multiplier: data.totalMultiplier,
        grid: data.grid,
        wins: data.wins,
        serverSeedHash: data.serverSeedHash,
        revealedServerSeed: data.revealedServerSeed,
        clientSeed: data.clientSeed,
        nonce: data.nonce,
        rngRaw: data.rngRaw,
        endedAt: Date.now(),
      };
      recordSlotStat(round);
      recordWalletHistory({
        roundId: `slot-${data.roundId}`,
        gameType: 'case-opening',
        caseName: 'Slot',
        wonSkinName:
          data.totalMultiplier > 0
            ? `${data.totalMultiplier.toFixed(2)}× win`
            : 'No match',
        wonSkinRarity: data.totalMultiplier >= 10 ? 'covert' : data.totalMultiplier >= 2 ? 'classified' : 'milspec',
        wonSkinPriceCC: data.payoutCC,
        costCC: bet.toString(),
        serverSeedHash: data.serverSeedHash,
        clientSeed: data.clientSeed,
        nonce: data.nonce,
        rngRaw: data.rngRaw,
        endedAt: Date.now(),
      });

      if (data.totalMultiplier >= 5) {
        const net = payout - bet;
        toast.success(`${data.totalMultiplier.toFixed(2)}× hit!`, {
          description: `+${formatCC(net)} CC`,
        });
      }
      return true;
    } catch (err) {
      credit(bet);
      setPhase('idle');
      setError(err instanceof Error ? err.message : 'Spin başarısız.');
      return false;
    }
  }, [session, phase, betInput, balance, debit, credit, recordSlotStat, recordWalletHistory]);

  const onSpinComplete = useCallback(() => {
    setPhase('settled');
    if (autoSpinRemaining > 0) {
      autoSpinTimer.current = setTimeout(() => {
        setAutoSpinRemaining((n) => n - 1);
        void performSpin();
      }, 800);
    }
  }, [autoSpinRemaining, performSpin]);

  const onAutoSpin = useCallback(
    (count: number) => {
      if (phase === 'spinning') return;
      setAutoSpinRemaining(count - 1);
      void performSpin();
    },
    [phase, performSpin],
  );

  const onAutoSpinStop = useCallback(() => {
    setAutoSpinRemaining(0);
    if (autoSpinTimer.current !== null) clearTimeout(autoSpinTimer.current);
  }, []);

  const onReset = useCallback(() => {
    setPhase('idle');
    setLastSpin(null);
  }, []);

  const onHistorySelect = useCallback((round: SlotRoundStat) => {
    setSelectedRound(round);
    setModalOpen(true);
  }, []);

  return (
    <section className="space-y-4">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
        Tüm oyunlar
      </Link>

      <PageHeader
        eyebrow={<Badge size="sm" tone="accent">Slot · Beta</Badge>}
        title="Slot Machine"
        description="5 reel × 3 sıra. 8+ aynı sembol toplu öder. Sweet Bonanza tarzı dağılım."
        actions={
          session !== null && (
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
                  <dd className="inline">{session.nonce}</dd>
                </div>
              </dl>
            </details>
          )
        }
      />

      <Card variant="glass" radius="xl" padding="none" className="overflow-hidden">
        <SlotGrid
          grid={lastSpin?.grid ?? null}
          wins={lastSpin?.wins ?? []}
          phase={phase}
          onSpinComplete={onSpinComplete}
          spinMs={SPIN_MS}
        />
        <BetPanel
          phase={phase}
          betInput={betInput}
          onBetChange={setBetInput}
          onSpin={() => void performSpin()}
          onAutoSpin={onAutoSpin}
          onAutoSpinStop={onAutoSpinStop}
          onReset={onReset}
          balance={balance}
          sessionReady={session !== null}
          autoSpinActive={autoSpinRemaining > 0}
          autoSpinRemaining={autoSpinRemaining}
        />
        {error !== null && (
          <div className="border-t border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
            {error}
          </div>
        )}
      </Card>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip rounds={rounds.slice(0, 30)} onSelect={onHistorySelect} />
      </Card>

      <PersonalStats />

      <RoundDetailModal open={modalOpen} onOpenChange={setModalOpen} round={selectedRound} />
    </section>
  );
}
