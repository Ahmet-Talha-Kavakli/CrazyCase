'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Flame, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  floorMultiplier,
  MINES_GRID_SIZE,
  minesMultiplier,
} from '@crazycase/game-mines';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/typography';
import { useWallet } from '@/lib/store';
import { useMinesStats, type MinesRoundStat } from '@/lib/mines-stats';
import { formatCC } from '@/lib/format';
import { MinesGrid } from './mines-grid';
import { BetPanel, type MinesPhase } from './bet-panel';
import { StatsStrip } from './stats-strip';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface StartResponse {
  roundId: string;
  mineCount: number;
  nonce: number;
  serverSeedHash: string;
  currentMultiplier: number;
  nextMultiplier: number;
  maxMultiplier: number;
}

interface RevealResponse {
  roundId: string;
  tileIndex: number;
  revealed: number[];
  isMine: boolean;
  busted: boolean;
  safeCount: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  mines: number[] | null;
  clientSeed: string | null;
  revealedServerSeed: string | null;
  rngRaw: string | null;
}

interface CashoutResponse {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  safeCount: number;
  mines: number[];
  revealed: number[];
  clientSeed: string;
  revealedServerSeed: string;
  serverSeedHash: string;
  nonce: number;
  rngRaw: string;
}

interface ActiveRound {
  roundId: string;
  betCC: bigint;
  mineCount: number;
  revealed: number[];
  busted: boolean;
  cashedOut: boolean;
  knownMines: number[] | null;
  bustedTile: number | null;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  nonce: number;
}

const DEFAULT_BET = '100';
const DEFAULT_MINES = 3;

export function MinesRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordMinesStat = useMinesStats((s) => s.recordRound);
  const history = useMinesStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [betInput, setBetInput] = useState(DEFAULT_BET);
  const [mineCount, setMineCount] = useState(DEFAULT_MINES);
  const [round, setRound] = useState<ActiveRound | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedRound, setSelectedRound] = useState<MinesRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/mines/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  const phase: MinesPhase = useMemo(() => {
    if (round === null) return 'idle';
    if (round.busted) return 'busted';
    if (round.cashedOut) return 'cashed';
    return 'running';
  }, [round]);

  const balance = BigInt(balanceCC);

  // Derive max multiplier preview based on current mineCount during idle.
  const idlePreviewMax = useMemo(
    () => floorMultiplier(minesMultiplier(MINES_GRID_SIZE - mineCount, mineCount)),
    [mineCount],
  );
  const idleNext = useMemo(
    () => floorMultiplier(minesMultiplier(1, mineCount)),
    [mineCount],
  );

  const displayCurrent = round !== null ? round.currentMultiplier : 1.0;
  const displayNext = round !== null ? round.nextMultiplier : idleNext;
  const displayMax = round !== null ? round.maxMultiplier : idlePreviewMax;
  const displayMines = round !== null ? round.mineCount : mineCount;
  const safeReveals = useMemo(() => {
    if (round === null) return 0;
    return round.busted
      ? round.revealed.length - 1
      : round.revealed.length;
  }, [round]);

  const potentialPayoutCC = useMemo(() => {
    if (round === null) return 0n;
    return (round.betCC * BigInt(Math.round(round.currentMultiplier * 100))) / 100n;
  }, [round]);

  const canCashout = phase === 'running' && round !== null && round.revealed.length > 0;

  // ─── Actions ─────────────────────────────────────────────────────────────

  const start = useCallback(async () => {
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
      const response = await fetch('/api/games/mines/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.sessionId, betCC: bet.toString(), mineCount }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Round başlatılamadı (${response.status})`);
      }
      const data = (await response.json()) as StartResponse;
      setRound({
        roundId: data.roundId,
        betCC: bet,
        mineCount: data.mineCount,
        revealed: [],
        busted: false,
        cashedOut: false,
        knownMines: null,
        bustedTile: null,
        currentMultiplier: data.currentMultiplier,
        nextMultiplier: data.nextMultiplier,
        maxMultiplier: data.maxMultiplier,
        nonce: data.nonce,
      });
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));
    } catch (err) {
      credit(bet);
      setError(err instanceof Error ? err.message : 'Round başlatılamadı.');
    } finally {
      setBusy(false);
    }
  }, [session, busy, phase, betInput, balance, mineCount, debit, credit]);

  const onTileClick = useCallback(
    async (index: number) => {
      if (session === null || round === null || busy) return;
      if (phase !== 'running') return;
      if (round.revealed.includes(index)) return;

      setError(null);
      setBusy(true);
      try {
        const response = await fetch('/api/games/mines/round/reveal', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId: session.sessionId,
            roundId: round.roundId,
            tileIndex: index,
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Reveal reddedildi (${response.status})`);
        }
        const data = (await response.json()) as RevealResponse;
        setRound((prev) =>
          prev === null
            ? prev
            : {
                ...prev,
                revealed: data.revealed,
                busted: data.busted,
                knownMines: data.busted ? data.mines : null,
                bustedTile: data.busted ? index : null,
                currentMultiplier: data.currentMultiplier,
                nextMultiplier: data.nextMultiplier,
                maxMultiplier: data.maxMultiplier,
              },
        );

        if (data.busted && data.mines !== null && data.clientSeed !== null && data.revealedServerSeed !== null && data.rngRaw !== null) {
          settleBust({
            betCC: round.betCC,
            mineCount: round.mineCount,
            revealed: data.revealed,
            mines: data.mines,
            nonce: round.nonce,
            clientSeed: data.clientSeed,
            revealedServerSeed: data.revealedServerSeed,
            serverSeedHash: session.serverSeedHash,
            rngRaw: data.rngRaw,
            roundId: round.roundId,
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Tile açılamadı.');
      } finally {
        setBusy(false);
      }
    },
    [session, round, busy, phase],
  );

  const cashout = useCallback(async () => {
    if (session === null || round === null || busy) return;
    if (!canCashout) return;
    setError(null);
    setBusy(true);
    try {
      const response = await fetch('/api/games/mines/round/cashout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          roundId: round.roundId,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Cashout reddedildi (${response.status})`);
      }
      const data = (await response.json()) as CashoutResponse;
      const payout = BigInt(data.payoutCC);
      credit(payout);
      setRound((prev) =>
        prev === null
          ? prev
          : {
              ...prev,
              cashedOut: true,
              knownMines: data.mines,
              currentMultiplier: data.multiplier,
              nextMultiplier: null,
            },
      );
      settleCashout({
        betCC: round.betCC,
        mineCount: round.mineCount,
        multiplier: data.multiplier,
        revealed: data.revealed,
        mines: data.mines,
        nonce: data.nonce,
        clientSeed: data.clientSeed,
        revealedServerSeed: data.revealedServerSeed,
        serverSeedHash: data.serverSeedHash,
        rngRaw: data.rngRaw,
        payoutCC: payout,
        roundId: data.roundId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout başarısız.');
    } finally {
      setBusy(false);
    }
  }, [session, round, busy, canCashout, credit]);

  const reset = useCallback(() => {
    setRound(null);
    setError(null);
  }, []);

  // ─── Settle helpers (record stats + history + toast) ─────────────────────

  const settleBust = useCallback(
    (args: {
      betCC: bigint;
      mineCount: number;
      revealed: number[];
      mines: number[];
      nonce: number;
      clientSeed: string;
      revealedServerSeed: string;
      serverSeedHash: string;
      rngRaw: string;
      roundId: string;
    }) => {
      const safeReveals = Math.max(0, args.revealed.length - 1);
      const stat: MinesRoundStat = {
        roundId: args.roundId,
        betCC: args.betCC.toString(),
        payoutCC: '0',
        multiplier: 1.0,
        mineCount: args.mineCount,
        safeReveals,
        busted: true,
        serverSeedHash: args.serverSeedHash,
        revealedServerSeed: args.revealedServerSeed,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        mines: args.mines,
        revealed: args.revealed,
        endedAt: Date.now(),
      };
      recordMinesStat(stat);
      recordWalletHistory({
        roundId: `mines-${args.roundId}`,
        gameType: 'mines',
        caseName: 'Mines',
        wonSkinName: `Bust · ${args.mineCount} mayın · ${safeReveals} safe`,
        wonSkinRarity: 'classified',
        wonSkinPriceCC: '0',
        costCC: args.betCC.toString(),
        serverSeedHash: args.serverSeedHash,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        endedAt: Date.now(),
      });
      toast.error('Mayın!', {
        description: `−${formatCC(args.betCC)} CC · ${safeReveals} güvenli`,
        icon: <Flame className="h-4 w-4 text-[color:var(--color-system-red)]" aria-hidden />,
      });
    },
    [recordMinesStat, recordWalletHistory],
  );

  const settleCashout = useCallback(
    (args: {
      betCC: bigint;
      mineCount: number;
      multiplier: number;
      revealed: number[];
      mines: number[];
      nonce: number;
      clientSeed: string;
      revealedServerSeed: string;
      serverSeedHash: string;
      rngRaw: string;
      payoutCC: bigint;
      roundId: string;
    }) => {
      const stat: MinesRoundStat = {
        roundId: args.roundId,
        betCC: args.betCC.toString(),
        payoutCC: args.payoutCC.toString(),
        multiplier: args.multiplier,
        mineCount: args.mineCount,
        safeReveals: args.revealed.length,
        busted: false,
        serverSeedHash: args.serverSeedHash,
        revealedServerSeed: args.revealedServerSeed,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        mines: args.mines,
        revealed: args.revealed,
        endedAt: Date.now(),
      };
      recordMinesStat(stat);
      recordWalletHistory({
        roundId: `mines-${args.roundId}`,
        gameType: 'mines',
        caseName: 'Mines',
        wonSkinName: `Cashed · ${args.multiplier.toFixed(2)}× · ${args.revealed.length} safe`,
        wonSkinRarity: 'covert',
        wonSkinPriceCC: args.payoutCC.toString(),
        costCC: args.betCC.toString(),
        serverSeedHash: args.serverSeedHash,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        endedAt: Date.now(),
      });
      const net = args.payoutCC - args.betCC;
      if (net > 0n) {
        toast.success(`Çekildin · ${args.multiplier.toFixed(2)}×`, {
          description: `+${formatCC(net)} CC kazandın`,
        });
      } else {
        toast(`Çekildin · ${args.multiplier.toFixed(2)}×`, {
          description: `${formatCC(net)} CC`,
        });
      }
    },
    [recordMinesStat, recordWalletHistory],
  );

  // ─── Render ──────────────────────────────────────────────────────────────

  const overlayLabel =
    phase === 'busted'
      ? 'PATLADI'
      : phase === 'cashed'
        ? `ÇEKILDIN · ${round?.currentMultiplier.toFixed(2)}×`
        : phase === 'running'
          ? round?.revealed.length === 0
            ? 'BIR KARE SEÇ'
            : 'AKTIVE'
          : 'YENI ROUND';
  const overlayColor =
    phase === 'busted'
      ? 'var(--color-system-red)'
      : phase === 'cashed'
        ? 'var(--color-system-green)'
        : phase === 'running'
          ? 'var(--color-label-primary)'
          : 'var(--color-label-secondary)';

  return (
    <section className="space-y-4">
      <style>{`
        @keyframes mines-pop {
          0%   { transform: scale(0.7); opacity: 0; }
          70%  { transform: scale(1.06); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes mines-shake {
          0%, 100% { transform: translate(0, 0); }
          20% { transform: translate(-2px, 1px); }
          40% { transform: translate(2px, -1px); }
          60% { transform: translate(-1px, 2px); }
          80% { transform: translate(1px, -2px); }
        }
        @keyframes mines-pulse-num {
          0% { transform: scale(1); }
          40% { transform: scale(1.08); }
          100% { transform: scale(1); }
        }
        .mines-num {
          animation: mines-pulse-num 240ms ease-out;
        }
      `}</style>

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
            Mines · Solo · Beta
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

      <StatsStrip
        currentMultiplier={displayCurrent}
        nextMultiplier={displayNext}
        safeReveals={safeReveals}
        mineCount={displayMines}
        maxMultiplier={displayMax}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" padding="none" radius="xl" className="flex flex-col overflow-hidden">
          <div className="relative grid gap-4 p-4 sm:p-6 md:grid-cols-[1fr_180px] md:items-center">
            <div className="mx-auto w-full max-w-[440px]">
              <MinesGrid
                revealed={round?.revealed ?? []}
                knownMines={round?.knownMines ?? null}
                bustedTile={round?.bustedTile ?? null}
                interactive={phase === 'running' && !busy}
                showAllMines={phase === 'busted' || phase === 'cashed'}
                onTileClick={onTileClick}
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
                key={displayCurrent}
                className="mines-num font-bold tabular-nums"
                style={{
                  fontSize: 'clamp(40px, 7vw, 64px)',
                  lineHeight: 1,
                  color: overlayColor,
                  textShadow: `0 0 60px ${
                    phase === 'cashed' || phase === 'busted'
                      ? overlayColor
                      : 'var(--color-accent)'
                  }44`,
                }}
              >
                {displayCurrent.toFixed(2)}×
              </div>
              {phase === 'running' && round !== null && (
                <div className="mt-2 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-1.5 text-[12px]">
                  <span className="text-[color:var(--color-label-tertiary)]">Bahis</span>{' '}
                  <span className="font-medium tabular-nums text-[color:var(--color-label-primary)]">
                    {formatCC(round.betCC)} CC
                  </span>
                  <span className="mx-2 text-[color:var(--color-label-tertiary)]">·</span>
                  <span className="font-semibold tabular-nums text-[color:var(--color-system-green)]">
                    {formatCC(potentialPayoutCC)} CC
                  </span>
                </div>
              )}
              {phase === 'idle' && (
                <div className="mt-2 text-[12px] text-[color:var(--color-label-tertiary)]">
                  Maks: {idlePreviewMax.toFixed(2)}× · Sonraki: {idleNext.toFixed(2)}×
                </div>
              )}
              {phase === 'busted' && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-[color:var(--color-system-red)]">
                  <Flame className="h-3.5 w-3.5" aria-hidden /> Mayına bastın
                </div>
              )}
              {phase === 'cashed' && (
                <div className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-[color:var(--color-system-green)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden /> Tebrikler
                </div>
              )}
            </div>
          </div>

          <BetPanel
            phase={phase}
            betInput={betInput}
            mineCount={mineCount}
            onBetChange={setBetInput}
            onMineCountChange={setMineCount}
            onStart={start}
            onCashout={cashout}
            onReset={reset}
            balance={balance}
            potentialPayoutCC={potentialPayoutCC}
            currentMultiplier={displayCurrent}
            canCashout={canCashout && !busy}
            sessionReady={session !== null}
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

      <RoundDetailModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        round={selectedRound}
      />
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
