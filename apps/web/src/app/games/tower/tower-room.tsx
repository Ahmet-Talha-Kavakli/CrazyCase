'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Flame, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  floorMultiplier,
  TOWER_DIFFICULTY_CONFIG,
  towerMaxMultiplier,
  towerMultiplier,
  type TowerDifficulty,
} from '@crazycase/game-tower';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/typography';
import { useWallet } from '@/lib/store';
import { useTowerStats, type TowerRoundStat } from '@/lib/tower-stats';
import { formatCC } from '@/lib/format';
import { TowerGrid } from './tower-grid';
import { BetPanel, type TowerPhase } from './bet-panel';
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
  difficulty: TowerDifficulty;
  rows: number;
  cols: number;
  minesPerRow: number;
  nonce: number;
  serverSeedHash: string;
  currentMultiplier: number;
  nextMultiplier: number;
  maxMultiplier: number;
}

interface RevealResponse {
  roundId: string;
  rowIndex: number;
  columnIndex: number;
  revealed: number[];
  isMine: boolean;
  busted: boolean;
  level: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  toppedOut: boolean;
  layout: number[][] | null;
  clientSeed: string | null;
  revealedServerSeed: string | null;
  rngRaw: string | null;
  payoutCC: string | null;
}

interface CashoutResponse {
  roundId: string;
  betCC: string;
  payoutCC: string;
  multiplier: number;
  level: number;
  difficulty: TowerDifficulty;
  layout: number[][];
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
  difficulty: TowerDifficulty;
  revealed: number[];
  busted: boolean;
  cashedOut: boolean;
  toppedOut: boolean;
  knownLayout: number[][] | null;
  currentMultiplier: number;
  nextMultiplier: number | null;
  maxMultiplier: number;
  level: number;
  nonce: number;
}

const DEFAULT_BET = '100';
const DEFAULT_DIFFICULTY: TowerDifficulty = 'easy';

export function TowerRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordTowerStat = useTowerStats((s) => s.recordRound);
  const history = useTowerStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [betInput, setBetInput] = useState(DEFAULT_BET);
  const [difficulty, setDifficulty] = useState<TowerDifficulty>(DEFAULT_DIFFICULTY);
  const [round, setRound] = useState<ActiveRound | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedRound, setSelectedRound] = useState<TowerRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/tower/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  const phase: TowerPhase = useMemo(() => {
    if (round === null) return 'idle';
    if (round.busted) return 'busted';
    if (round.cashedOut) return 'cashed';
    return 'running';
  }, [round]);

  const balance = BigInt(balanceCC);

  // Idle previews — based on the difficulty selector.
  const idlePreviewMax = useMemo(
    () => floorMultiplier(towerMaxMultiplier(difficulty)),
    [difficulty],
  );
  const idleNext = useMemo(() => floorMultiplier(towerMultiplier(1, difficulty)), [difficulty]);
  const idleCfg = TOWER_DIFFICULTY_CONFIG[difficulty];

  const activeDifficulty = round !== null ? round.difficulty : difficulty;
  const displayCurrent = round !== null ? round.currentMultiplier : 1.0;
  const displayNext = round !== null ? round.nextMultiplier : idleNext;
  const displayMax = round !== null ? round.maxMultiplier : idlePreviewMax;

  const potentialPayoutCC = useMemo(() => {
    if (round === null) return 0n;
    return (round.betCC * BigInt(Math.round(round.currentMultiplier * 100))) / 100n;
  }, [round]);

  const canCashout = phase === 'running' && round !== null && round.level > 0;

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
      const response = await fetch('/api/games/tower/round/start', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          betCC: bet.toString(),
          difficulty,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Round başlatılamadı (${response.status})`);
      }
      const data = (await response.json()) as StartResponse;
      setRound({
        roundId: data.roundId,
        betCC: bet,
        difficulty: data.difficulty,
        revealed: [],
        busted: false,
        cashedOut: false,
        toppedOut: false,
        knownLayout: null,
        currentMultiplier: data.currentMultiplier,
        nextMultiplier: data.nextMultiplier,
        maxMultiplier: data.maxMultiplier,
        level: 0,
        nonce: data.nonce,
      });
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));
    } catch (err) {
      credit(bet);
      setError(err instanceof Error ? err.message : 'Round başlatılamadı.');
    } finally {
      setBusy(false);
    }
  }, [session, busy, phase, betInput, balance, difficulty, debit, credit]);

  const onTileClick = useCallback(
    async (rowIndex: number, columnIndex: number) => {
      if (session === null || round === null || busy) return;
      if (phase !== 'running') return;
      if (rowIndex !== round.level) return;

      setError(null);
      setBusy(true);
      try {
        const response = await fetch('/api/games/tower/round/reveal', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sessionId: session.sessionId,
            roundId: round.roundId,
            rowIndex,
            columnIndex,
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Reveal reddedildi (${response.status})`);
        }
        const data = (await response.json()) as RevealResponse;
        const snapshot = round; // capture before setRound
        setRound((prev) =>
          prev === null
            ? prev
            : {
                ...prev,
                revealed: data.revealed,
                busted: data.busted,
                cashedOut: data.toppedOut ? true : prev.cashedOut,
                toppedOut: data.toppedOut,
                knownLayout: data.busted || data.toppedOut ? data.layout : null,
                currentMultiplier: data.currentMultiplier,
                nextMultiplier: data.nextMultiplier,
                maxMultiplier: data.maxMultiplier,
                level: data.level,
              },
        );

        if (
          data.busted &&
          data.layout !== null &&
          data.clientSeed !== null &&
          data.revealedServerSeed !== null &&
          data.rngRaw !== null
        ) {
          settleBust({
            betCC: snapshot.betCC,
            difficulty: snapshot.difficulty,
            revealed: data.revealed,
            layout: data.layout,
            level: data.level,
            nonce: snapshot.nonce,
            clientSeed: data.clientSeed,
            revealedServerSeed: data.revealedServerSeed,
            serverSeedHash: session.serverSeedHash,
            rngRaw: data.rngRaw,
            roundId: snapshot.roundId,
          });
        } else if (
          data.toppedOut &&
          data.layout !== null &&
          data.clientSeed !== null &&
          data.revealedServerSeed !== null &&
          data.rngRaw !== null &&
          data.payoutCC !== null
        ) {
          const payout = BigInt(data.payoutCC);
          credit(payout);
          settleCashout({
            betCC: snapshot.betCC,
            difficulty: snapshot.difficulty,
            multiplier: data.currentMultiplier,
            revealed: data.revealed,
            layout: data.layout,
            level: data.level,
            nonce: snapshot.nonce,
            clientSeed: data.clientSeed,
            revealedServerSeed: data.revealedServerSeed,
            serverSeedHash: session.serverSeedHash,
            rngRaw: data.rngRaw,
            payoutCC: payout,
            roundId: snapshot.roundId,
            kind: 'top-out',
          });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Kare açılamadı.');
      } finally {
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [session, round, busy, phase, credit],
  );

  const cashout = useCallback(async () => {
    if (session === null || round === null || busy) return;
    if (!canCashout) return;
    setError(null);
    setBusy(true);
    try {
      const response = await fetch('/api/games/tower/round/cashout', {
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
              knownLayout: data.layout,
              currentMultiplier: data.multiplier,
              nextMultiplier: null,
            },
      );
      settleCashout({
        betCC: round.betCC,
        difficulty: data.difficulty,
        multiplier: data.multiplier,
        revealed: data.revealed,
        layout: data.layout,
        level: data.level,
        nonce: data.nonce,
        clientSeed: data.clientSeed,
        revealedServerSeed: data.revealedServerSeed,
        serverSeedHash: data.serverSeedHash,
        rngRaw: data.rngRaw,
        payoutCC: payout,
        roundId: data.roundId,
        kind: 'cashout',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cashout başarısız.');
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, round, busy, canCashout, credit]);

  const reset = useCallback(() => {
    setRound(null);
    setError(null);
  }, []);

  // ─── Settle helpers (record stats + history + toast) ─────────────────────

  const settleBust = useCallback(
    (args: {
      betCC: bigint;
      difficulty: TowerDifficulty;
      revealed: number[];
      layout: number[][];
      level: number;
      nonce: number;
      clientSeed: string;
      revealedServerSeed: string;
      serverSeedHash: string;
      rngRaw: string;
      roundId: string;
    }) => {
      const cfg = TOWER_DIFFICULTY_CONFIG[args.difficulty];
      const stat: TowerRoundStat = {
        roundId: args.roundId,
        betCC: args.betCC.toString(),
        payoutCC: '0',
        multiplier: 1.0,
        difficulty: args.difficulty,
        rows: cfg.rows,
        cols: cfg.cols,
        minesPerRow: cfg.minesPerRow,
        level: args.level,
        busted: true,
        serverSeedHash: args.serverSeedHash,
        revealedServerSeed: args.revealedServerSeed,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        layout: args.layout,
        revealed: args.revealed,
        endedAt: Date.now(),
      };
      recordTowerStat(stat);
      recordWalletHistory({
        roundId: `tower-${args.roundId}`,
        gameType: 'tower',
        caseName: 'Tower',
        wonSkinName: `Bust · ${args.difficulty} · Level ${args.level}`,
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
        description: `−${formatCC(args.betCC)} CC · Level ${args.level}`,
        icon: <Flame className="h-4 w-4 text-[color:var(--color-system-red)]" aria-hidden />,
      });
    },
    [recordTowerStat, recordWalletHistory],
  );

  const settleCashout = useCallback(
    (args: {
      betCC: bigint;
      difficulty: TowerDifficulty;
      multiplier: number;
      revealed: number[];
      layout: number[][];
      level: number;
      nonce: number;
      clientSeed: string;
      revealedServerSeed: string;
      serverSeedHash: string;
      rngRaw: string;
      payoutCC: bigint;
      roundId: string;
      kind: 'cashout' | 'top-out';
    }) => {
      const cfg = TOWER_DIFFICULTY_CONFIG[args.difficulty];
      const stat: TowerRoundStat = {
        roundId: args.roundId,
        betCC: args.betCC.toString(),
        payoutCC: args.payoutCC.toString(),
        multiplier: args.multiplier,
        difficulty: args.difficulty,
        rows: cfg.rows,
        cols: cfg.cols,
        minesPerRow: cfg.minesPerRow,
        level: args.level,
        busted: false,
        serverSeedHash: args.serverSeedHash,
        revealedServerSeed: args.revealedServerSeed,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        layout: args.layout,
        revealed: args.revealed,
        endedAt: Date.now(),
      };
      recordTowerStat(stat);
      recordWalletHistory({
        roundId: `tower-${args.roundId}`,
        gameType: 'tower',
        caseName: 'Tower',
        wonSkinName: `${args.kind === 'top-out' ? 'Topped' : 'Cashed'} · ${args.multiplier.toFixed(2)}× · L${args.level}`,
        wonSkinRarity: args.kind === 'top-out' ? 'covert' : 'covert',
        wonSkinPriceCC: args.payoutCC.toString(),
        costCC: args.betCC.toString(),
        serverSeedHash: args.serverSeedHash,
        clientSeed: args.clientSeed,
        nonce: args.nonce,
        rngRaw: args.rngRaw,
        endedAt: Date.now(),
      });
      const net = args.payoutCC - args.betCC;
      const label = args.kind === 'top-out' ? 'Tepedesin' : 'Çekildin';
      if (net > 0n) {
        toast.success(`${label} · ${args.multiplier.toFixed(2)}×`, {
          description: `+${formatCC(net)} CC kazandın`,
        });
      } else {
        toast(`${label} · ${args.multiplier.toFixed(2)}×`, {
          description: `${formatCC(net)} CC`,
        });
      }
    },
    [recordTowerStat, recordWalletHistory],
  );

  // ─── Render ──────────────────────────────────────────────────────────────

  const overlayLabel =
    phase === 'busted'
      ? 'PATLADI'
      : phase === 'cashed'
        ? round?.toppedOut
          ? 'TEPE · TAMAMLANDI'
          : `ÇEKILDIN · ${round?.currentMultiplier.toFixed(2)}×`
        : phase === 'running'
          ? round !== null && round.level === 0
            ? `BIR KARE SEÇ · ${round.difficulty.toUpperCase()}`
            : `LEVEL ${round?.level ?? 0}`
          : `${difficulty.toUpperCase()} · ${idleCfg.cols}c · ${idleCfg.minesPerRow}m`;
  const overlayColor =
    phase === 'busted'
      ? 'var(--color-system-red)'
      : phase === 'cashed'
        ? 'var(--color-system-green)'
        : phase === 'running'
          ? 'var(--color-accent)'
          : 'var(--color-label-secondary)';

  return (
    <section className="space-y-4">
      <style>{`
        @keyframes tower-pop {
          0%   { transform: scale(0.7); opacity: 0; }
          70%  { transform: scale(1.06); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes tower-shake {
          0%, 100% { transform: translate(0, 0); }
          20% { transform: translate(-2px, 1px); }
          40% { transform: translate(2px, -1px); }
          60% { transform: translate(-1px, 2px); }
          80% { transform: translate(1px, -2px); }
        }
        @keyframes tower-pulse-num {
          0% { transform: scale(1); }
          40% { transform: scale(1.08); }
          100% { transform: scale(1); }
        }
        .tower-num {
          animation: tower-pulse-num 240ms ease-out;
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
            Tower · Solo · Beta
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
          <div className="relative grid gap-4 p-4 sm:p-6 md:grid-cols-[1fr_220px] md:items-stretch">
            <div className="mx-auto w-full max-w-[440px]">
              <TowerGrid
                difficulty={activeDifficulty}
                revealed={round?.revealed ?? []}
                knownLayout={round?.knownLayout ?? null}
                showAllMines={phase === 'busted' || phase === 'cashed'}
                busted={round?.busted ?? false}
                cashed={round?.cashedOut ?? false}
                interactive={phase === 'running' && !busy}
                onTileClick={onTileClick}
              />
            </div>

            <div className="flex flex-col items-center justify-center gap-2 text-center md:items-start md:text-left">
              <div
                className="text-[10px] font-semibold uppercase tracking-[0.3em]"
                style={{ color: overlayColor }}
              >
                {overlayLabel}
              </div>
              <div
                key={displayCurrent}
                className="tower-num font-bold tabular-nums"
                style={{
                  fontSize: 'clamp(36px, 6vw, 56px)',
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
                <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-1.5 text-[12px]">
                  <div>
                    <span className="text-[color:var(--color-label-tertiary)]">Bahis</span>{' '}
                    <span className="font-medium tabular-nums text-[color:var(--color-label-primary)]">
                      {formatCC(round.betCC)} CC
                    </span>
                  </div>
                  <div className="mt-0.5">
                    <span className="text-[color:var(--color-label-tertiary)]">Potansiyel</span>{' '}
                    <span className="font-semibold tabular-nums text-[color:var(--color-system-green)]">
                      {formatCC(potentialPayoutCC)} CC
                    </span>
                  </div>
                  {displayNext !== null && (
                    <div className="mt-0.5">
                      <span className="text-[color:var(--color-label-tertiary)]">Sonraki</span>{' '}
                      <span className="font-semibold tabular-nums text-[color:var(--color-accent)]">
                        {displayNext.toFixed(2)}×
                      </span>
                    </div>
                  )}
                </div>
              )}
              {phase === 'idle' && (
                <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-1.5 text-[12px]">
                  <div>
                    <span className="text-[color:var(--color-label-tertiary)]">Maks</span>{' '}
                    <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                      {displayMax.toFixed(2)}×
                    </span>
                  </div>
                  <div className="mt-0.5">
                    <span className="text-[color:var(--color-label-tertiary)]">İlk satır</span>{' '}
                    <span className="font-semibold tabular-nums text-[color:var(--color-accent)]">
                      {idleNext.toFixed(2)}×
                    </span>
                  </div>
                  <div className="mt-0.5">
                    <span className="text-[color:var(--color-label-tertiary)]">Yapı</span>{' '}
                    <span className="font-medium tabular-nums text-[color:var(--color-label-primary)]">
                      {idleCfg.rows} satır · {idleCfg.cols} sütun · {idleCfg.minesPerRow} mayın
                    </span>
                  </div>
                </div>
              )}
              {phase === 'busted' && (
                <div className="inline-flex items-center gap-1.5 text-[12px] text-[color:var(--color-system-red)]">
                  <Flame className="h-3.5 w-3.5" aria-hidden /> Mayına bastın
                </div>
              )}
              {phase === 'cashed' && (
                <div className="inline-flex items-center gap-1.5 text-[12px] text-[color:var(--color-system-green)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden />{' '}
                  {round?.toppedOut ? 'Tepeye ulaştın' : 'Tebrikler'}
                </div>
              )}
            </div>
          </div>

          <BetPanel
            phase={phase}
            betInput={betInput}
            difficulty={difficulty}
            onBetChange={setBetInput}
            onDifficultyChange={setDifficulty}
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
