'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import type { WheelColor } from '@crazycase/game-wheel';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { useWallet } from '@/lib/store';
import { useWheelStats } from '@/lib/wheel-stats';
import { formatCC } from '@/lib/format';
import {
  getOrCreateWheelIdentity,
  type WheelIdentity,
} from '@/lib/wheel-identity';
import { FortuneWheel } from './fortune-wheel';
import { HistoryStrip, type WheelHistoryItem } from './history-strip';
import { BetPanel, COLOR_ORDER, type BettorPreview, type MyBets } from './bet-panel';
import { LiveBettorsPanel, type LiveBettor } from './live-bettors';
import { StatsStrip } from './stats-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';
import type { Phase } from '@/lib/wheel-room';
import { cn } from '@crazycase/ui/lib/cn';

interface Snapshot {
  roundId: number;
  phase: Phase;
  phaseStartedAt: number;
  serverSeedHash: string;
  nonce: number;
  bettors: LiveBettor[];
  winningSegment: number | null;
  winningColor: WheelColor | null;
  revealedServerSeed: string | null;
  history: {
    roundId: number;
    winningSegment: number;
    winningColor: WheelColor;
    revealedServerSeed: string;
    nonce: number;
  }[];
  timings: { bettingMs: number; spinningMs: number; resultMs: number };
}

const POLL_INTERVAL_MS = 600;
const BIG_WIN_THRESHOLD_CC = 1000n;
const DEFAULT_TIMINGS = { bettingMs: 10_000, spinningMs: 6_000, resultMs: 4_000 } as const;

const COLOR_DISPLAY: Record<WheelColor, string> = {
  yellow: 'SARI',
  red: 'KIRMIZI',
  blue: 'MAVİ',
  gold: 'ALTIN',
};

const COLOR_HEX_CSS: Record<WheelColor, string> = {
  yellow: '#ffcd00',
  red: 'var(--color-system-red)',
  blue: '#4aa6ff',
  gold: '#ffc857',
};

export function WheelRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordStat = useWheelStats((s) => s.recordRound);

  const [identity, setIdentity] = useState<WheelIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [betInput, setBetInput] = useState('100');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [selectedRound, setSelectedRound] = useState<WheelHistoryItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const lastSettledRoundId = useRef<number | null>(null);
  const announcedBigWins = useRef<Set<string>>(new Set());

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    setIdentity(getOrCreateWheelIdentity());
  }, []);

  // Polling.
  useEffect(() => {
    let cancelled = false;
    const fetchState = async () => {
      try {
        const response = await fetch('/api/games/wheel/state');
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

  // 10Hz wall clock so countdowns refresh.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);

  // Settle local wallet + stats once per finished round (result phase).
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'result' || snap.winningColor === null) return;
    if (lastSettledRoundId.current === snap.roundId) return;
    lastSettledRoundId.current = snap.roundId;
    announcedBigWins.current = new Set();

    const me = snap.bettors.find((b) => b.playerId === identity.playerId);
    if (me === undefined) return;

    const totalBet = BigInt(me.totalBet);
    const totalPayout = BigInt(me.totalPayout);
    if (totalPayout > 0n) credit(totalPayout);

    const winningStake = BigInt(me.betsByColor[snap.winningColor]);
    const won = winningStake > 0n;
    const colorsBet: WheelColor[] = COLOR_ORDER.filter(
      (c) => BigInt(me.betsByColor[c]) > 0n,
    );

    recordStat({
      roundId: snap.roundId,
      totalBetCC: me.totalBet,
      totalPayoutCC: me.totalPayout,
      winningColor: snap.winningColor,
      betColors: colorsBet,
      won,
      endedAt: Date.now(),
    });

    recordWalletHistory({
      roundId: `wheel-${snap.roundId}`,
      gameType: 'wheel',
      caseName: 'Wheel of Fortune',
      wonSkinName: won
        ? `${COLOR_DISPLAY[snap.winningColor]} · segment ${snap.winningSegment}`
        : `Kayıp · ${COLOR_DISPLAY[snap.winningColor]} ${snap.winningSegment}`,
      wonSkinRarity: won ? (snap.winningColor === 'gold' ? 'covert' : 'classified') : 'milspec',
      wonSkinPriceCC: me.totalPayout,
      costCC: me.totalBet,
      serverSeedHash: snap.serverSeedHash,
      clientSeed: `round-${snap.roundId}`,
      nonce: snap.nonce,
      rngRaw: '',
      endedAt: Date.now(),
    });

    if (totalPayout > totalBet) {
      const net = totalPayout - totalBet;
      toast.success(`Kazandın · ${COLOR_DISPLAY[snap.winningColor]}`, {
        description: `+${formatCC(net)} CC`,
      });
    } else if (totalBet > 0n) {
      toast.error(`Kaybettin · ${COLOR_DISPLAY[snap.winningColor]} ${snap.winningSegment}`, {
        description: `−${formatCC(totalBet)} CC`,
      });
    }
  }, [snap, identity, credit, recordStat, recordWalletHistory]);

  // Live "big win" toasts for OTHER players during the result phase.
  useEffect(() => {
    if (snap === null || identity === null) return;
    if (snap.phase !== 'result' || snap.winningColor === null) return;

    for (const bettor of snap.bettors) {
      if (bettor.playerId === identity.playerId) continue;
      if (!bettor.settled) continue;
      const payout = BigInt(bettor.totalPayout);
      const bet = BigInt(bettor.totalBet);
      const net = payout - bet;
      if (net < BIG_WIN_THRESHOLD_CC) continue;
      const key = `${snap.roundId}-${bettor.playerId}`;
      if (announcedBigWins.current.has(key)) continue;
      announcedBigWins.current.add(key);
      toast(`${bettor.username} büyük kazandı · ${COLOR_DISPLAY[snap.winningColor]}`, {
        description: `+${formatCC(net)} CC`,
      });
    }
  }, [snap, identity]);

  const balance = BigInt(balanceCC);

  const me = useMemo(() => {
    if (snap === null || identity === null) return null;
    return snap.bettors.find((b) => b.playerId === identity.playerId) ?? null;
  }, [snap, identity]);

  const myBets: MyBets = useMemo(() => {
    if (me === null) return { yellow: 0n, red: 0n, blue: 0n, gold: 0n };
    return {
      yellow: BigInt(me.betsByColor.yellow),
      red: BigInt(me.betsByColor.red),
      blue: BigInt(me.betsByColor.blue),
      gold: BigInt(me.betsByColor.gold),
    };
  }, [me]);

  const totalByColor: Record<WheelColor, bigint> = useMemo(() => {
    const totals: Record<WheelColor, bigint> = { yellow: 0n, red: 0n, blue: 0n, gold: 0n };
    if (snap === null) return totals;
    for (const b of snap.bettors) {
      totals.yellow += BigInt(b.betsByColor.yellow);
      totals.red += BigInt(b.betsByColor.red);
      totals.blue += BigInt(b.betsByColor.blue);
      totals.gold += BigInt(b.betsByColor.gold);
    }
    return totals;
  }, [snap]);

  const previewByColor: Record<WheelColor, BettorPreview[]> = useMemo(() => {
    const out: Record<WheelColor, BettorPreview[]> = {
      yellow: [],
      red: [],
      blue: [],
      gold: [],
    };
    if (snap === null) return out;
    for (const b of snap.bettors) {
      COLOR_ORDER.forEach((c) => {
        const amt = BigInt(b.betsByColor[c]);
        if (amt > 0n) {
          out[c].push({ playerId: b.playerId, username: b.username, amountCC: amt });
        }
      });
    }
    COLOR_ORDER.forEach((c) => {
      out[c].sort((a, b) => (b.amountCC > a.amountCC ? 1 : -1));
    });
    return out;
  }, [snap]);

  const timings = snap?.timings ?? DEFAULT_TIMINGS;

  const phase: Phase = snap?.phase ?? 'betting';
  const countdownMs = useMemo(() => {
    if (snap === null) return 0;
    const dur =
      snap.phase === 'betting'
        ? timings.bettingMs
        : snap.phase === 'spinning'
          ? timings.spinningMs
          : timings.resultMs;
    return dur - (now - snap.phaseStartedAt);
  }, [snap, now, timings]);

  const placeBet = useCallback(
    async (color: WheelColor) => {
      if (snap === null || identity === null) return;
      if (snap.phase !== 'betting') {
        setError('Bahis dönemi kapalı.');
        return;
      }
      const amount = parsePositiveBigInt(betInput);
      if (amount === null) {
        setError('Geçerli bir bahis miktarı gir.');
        return;
      }
      if (amount < 10n) {
        setError('En düşük bahis 10 CC.');
        return;
      }
      if (amount > balance) {
        setError('Yetersiz bakiye.');
        return;
      }
      setError(null);
      const ok = debit(amount);
      if (!ok) {
        setError('Bakiye çekilemedi.');
        return;
      }
      try {
        const response = await fetch('/api/games/wheel/bet', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            playerId: identity.playerId,
            username: identity.username,
            color,
            amountCC: amount.toString(),
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Bahis reddedildi (${response.status})`);
        }
      } catch (err) {
        credit(amount);
        setError(err instanceof Error ? err.message : 'Bahis yerleştirilemedi.');
      }
    },
    [snap, identity, betInput, balance, debit, credit],
  );

  const historyItems: WheelHistoryItem[] = useMemo(() => {
    if (snap === null) return [];
    return snap.history.map((h) => ({
      roundId: h.roundId,
      winningSegment: h.winningSegment,
      winningColor: h.winningColor,
      revealedServerSeed: h.revealedServerSeed,
      serverSeedHash: snap.roundId === h.roundId ? snap.serverSeedHash : undefined,
      nonce: h.nonce,
    }));
  }, [snap]);

  const onHistorySelect = useCallback(
    (item: WheelHistoryItem) => {
      const hash =
        snap !== null && snap.roundId === item.roundId ? snap.serverSeedHash : item.serverSeedHash;
      setSelectedRound({ ...item, ...(hash !== undefined ? { serverSeedHash: hash } : {}) });
      setModalOpen(true);
    },
    [snap],
  );

  const totalPotCC = useMemo(
    () => totalByColor.yellow + totalByColor.red + totalByColor.blue + totalByColor.gold,
    [totalByColor],
  );

  const lastHistory = snap?.history[0] ?? null;
  const myTotalBet = myBets.yellow + myBets.red + myBets.blue + myBets.gold;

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
            Wheel of Fortune · Multiplayer · Beta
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
        lastColor={lastHistory?.winningColor ?? null}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card variant="glass" padding="none" radius="xl" className="flex flex-col overflow-hidden">
          <div className="relative h-[340px] w-full overflow-hidden sm:h-[380px]">
            <FortuneWheel
              phase={phase}
              winningSegment={snap?.winningSegment ?? null}
              spinDurationMs={timings.spinningMs}
              roundId={snap?.roundId ?? 0}
            />
            <WheelOverlay
              phase={phase}
              winningColor={snap?.winningColor ?? null}
              winningSegment={snap?.winningSegment ?? null}
              countdownMs={countdownMs}
              bettorsCount={snap?.bettors.length ?? 0}
              myTotalBet={myTotalBet}
              myPayout={me !== null ? BigInt(me.totalPayout) : 0n}
            />
          </div>

          <BetPanel
            phase={phase}
            countdownMs={countdownMs}
            betInput={betInput}
            onBetChange={setBetInput}
            onBet={placeBet}
            balance={balance}
            myBets={myBets}
            previewByColor={previewByColor}
            totalByColor={totalByColor}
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
          winningColor={phase !== 'betting' ? (snap?.winningColor ?? null) : null}
          className="max-h-[640px]"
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
                roundId: selectedRound.roundId,
                winningSegment: selectedRound.winningSegment,
                winningColor: selectedRound.winningColor,
                revealedServerSeed: selectedRound.revealedServerSeed,
                serverSeedHash: selectedRound.serverSeedHash,
                nonce: selectedRound.nonce,
              }
        }
      />
    </section>
  );
}

function YouCard({
  identity,
  balance,
}: {
  identity: WheelIdentity | null;
  balance: bigint;
}) {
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

function WheelOverlay({
  phase,
  winningColor,
  winningSegment,
  countdownMs,
  bettorsCount,
  myTotalBet,
  myPayout,
}: {
  phase: Phase;
  winningColor: WheelColor | null;
  winningSegment: number | null;
  countdownMs: number;
  bettorsCount: number;
  myTotalBet: bigint;
  myPayout: bigint;
}) {
  const seconds = Math.max(0, Math.ceil(countdownMs / 1000));

  if (phase === 'betting') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex items-center justify-center">
        <div className="flex items-center gap-2 rounded-full border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)]/85 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[color:var(--color-label-secondary)] backdrop-blur">
          <span
            className="h-1.5 w-1.5 animate-pulse rounded-full bg-[color:var(--color-accent)]"
            aria-hidden
          />
          <span>Bahisler · {bettorsCount} oyuncu</span>
          <span className="text-[color:var(--color-label-tertiary)]">·</span>
          <span className="font-bold tabular-nums text-[color:var(--color-label-primary)]">
            {seconds}s
          </span>
        </div>
      </div>
    );
  }

  if (phase === 'spinning') {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-30 flex items-center justify-center">
        <div
          className={cn(
            'flex items-center gap-2 rounded-full border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)]/85 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] backdrop-blur',
            'text-[color:var(--color-accent)]',
          )}
        >
          <span
            className="h-1.5 w-1.5 animate-ping rounded-full bg-[color:var(--color-accent)]"
            aria-hidden
          />
          Çark dönüyor
        </div>
      </div>
    );
  }

  if (phase === 'result' && winningColor !== null && winningSegment !== null) {
    const won = myPayout > myTotalBet && myTotalBet > 0n;
    const lost = myTotalBet > 0n && myPayout === 0n;
    const net = myPayout - myTotalBet;
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-2 z-30 flex flex-col items-center gap-1.5">
        <div
          className="flex items-center gap-2 rounded-full border border-[color:var(--color-separator)] bg-[color:var(--color-surface-elevated)]/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] backdrop-blur"
          style={{ color: COLOR_HEX_CSS[winningColor] }}
        >
          Segment {winningSegment} · {COLOR_DISPLAY[winningColor]}
        </div>
        {won && (
          <div className="rounded-[--radius-sm] bg-[color:var(--color-system-green)]/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[color:var(--color-system-green)]">
            +{formatCC(net)} CC
          </div>
        )}
        {lost && (
          <div className="rounded-[--radius-sm] bg-[color:var(--color-system-red)]/15 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[color:var(--color-system-red)]">
            −{formatCC(myTotalBet)} CC
          </div>
        )}
      </div>
    );
  }

  return null;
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
