'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ShieldCheck, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import type { CoinflipSide } from '@crazycase/game-coinflip';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { useWallet } from '@/lib/store';
import { useCoinflipStats } from '@/lib/coinflip-stats';
import { formatCC } from '@/lib/format';
import { getOrCreateCrashIdentity, type CrashIdentity } from '@/lib/crash-identity';
import type { CoinflipSerialised } from '@/lib/coinflip-lobby';
import { LobbyGrid, type LobbyTab } from './lobby-grid';
import { CreateForm } from './create-form';
import { CoinflipFight } from './coinflip-fight';
import { StatsStrip } from './stats-strip';
import { PersonalStats } from './personal-stats';
import { HistoryStrip, type HistoryStripItem } from './history-strip';
import { RoundDetailModal } from './round-detail-modal';

interface Snapshot {
  open: CoinflipSerialised[];
  active: CoinflipSerialised[];
  recent: CoinflipSerialised[];
  timings: { fightMs: number; settledRetentionMs: number; openExpiryMs: number };
}

const POLL_INTERVAL_MS = 800;
const BIG_PUBLIC_WIN_THRESHOLD_CC = 5000n;
const DEFAULT_FIGHT_MS = 4500;

export function CoinflipRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordStat = useCoinflipStats((s) => s.recordRound);

  const [identity, setIdentity] = useState<CrashIdentity | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [tab, setTab] = useState<LobbyTab>('open');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<CoinflipSerialised | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  /** Coinflip ids where we've already accounted for settlement locally. */
  const settledHandled = useRef<Set<string>>(new Set());
  /** Coinflip ids where we've already toasted the "opponent joined" event. */
  const joinHandled = useRef<Set<string>>(new Set());
  /** Coinflip ids where we've already toasted a big public win. */
  const publicAnnounced = useRef<Set<string>>(new Set());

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
        const response = await fetch('/api/games/coinflip/state');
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

  const balance = BigInt(balanceCC);

  // My active coinflip = the one I'm participating in that's currently
  // fighting or just settled (and we haven't archived locally).
  const myActiveCoinflip = useMemo<CoinflipSerialised | null>(() => {
    if (snap === null || identity === null) return null;
    const pools = [...snap.active, ...snap.recent];
    return (
      pools.find(
        (cf) =>
          cf.createdBy.playerId === identity.playerId ||
          cf.opponent?.playerId === identity.playerId,
      ) ?? null
    );
  }, [snap, identity]);

  // Opponent-joined toasts — fire when one of my open coinflips transitions to fighting.
  useEffect(() => {
    if (snap === null || identity === null) return;
    for (const cf of snap.active) {
      if (cf.createdBy.playerId !== identity.playerId) continue;
      if (joinHandled.current.has(cf.id)) continue;
      joinHandled.current.add(cf.id);
      toast(`${cf.opponent?.username ?? 'Bir oyuncu'} katıldı`, {
        description: `Coinflip atılıyor · ${formatCC(BigInt(cf.betCC))} CC bahis`,
        icon: <Sparkles className="h-4 w-4" aria-hidden />,
      });
    }
  }, [snap, identity]);

  // Settlement of my coinflips — credit wallet + record stat + toast result.
  useEffect(() => {
    if (snap === null || identity === null) return;
    for (const cf of snap.recent) {
      if (cf.result === null) continue;
      const iAmCreator = cf.createdBy.playerId === identity.playerId;
      const iAmOpponent = cf.opponent?.playerId === identity.playerId;
      if (!iAmCreator && !iAmOpponent) continue;
      if (settledHandled.current.has(cf.id)) continue;
      settledHandled.current.add(cf.id);

      const bet = BigInt(cf.betCC);
      const payout = BigInt(cf.result.payoutCC);
      const iWon = cf.result.winnerId === identity.playerId;
      const mySide: CoinflipSide = iAmCreator ? cf.side : (cf.side === 'T' ? 'CT' : 'T');

      if (iWon) {
        credit(payout);
      }
      recordStat({
        coinflipId: cf.id,
        side: mySide,
        betCC: cf.betCC,
        payoutCC: iWon ? cf.result.payoutCC : '0',
        won: iWon,
        winnerSide: cf.result.winnerSide,
        endedAt: cf.settledAt ?? Date.now(),
      });
      recordWalletHistory({
        roundId: `coinflip-${cf.id}`,
        gameType: 'coinflip',
        caseName: 'Coinflip',
        wonSkinName: iWon
          ? `Coinflip · ${cf.result.winnerSide} kazandı`
          : `Coinflip · ${cf.result.winnerSide} kaybettim`,
        wonSkinRarity: iWon ? 'covert' : 'classified',
        wonSkinPriceCC: iWon ? cf.result.payoutCC : '0',
        costCC: cf.betCC,
        serverSeedHash: cf.serverSeedHash,
        clientSeed: cf.clientSeed,
        nonce: cf.nonce,
        rngRaw: cf.result.rngRaw,
        endedAt: cf.settledAt ?? Date.now(),
      });
      if (iWon) {
        toast.success(`Kazandın · ${cf.result.winnerSide}`, {
          description: `+${formatCC(payout - bet)} CC net`,
        });
      } else {
        toast.error(`Kaybettin · ${cf.result.winnerSide} geldi`, {
          description: `−${formatCC(bet)} CC`,
        });
      }
    }
  }, [snap, identity, credit, recordStat, recordWalletHistory]);

  // Big-public-win toasts — celebrate other people's chunky payouts.
  useEffect(() => {
    if (snap === null || identity === null) return;
    for (const cf of snap.recent) {
      if (cf.result === null) continue;
      if (publicAnnounced.current.has(cf.id)) continue;
      publicAnnounced.current.add(cf.id);
      const iInvolved =
        cf.createdBy.playerId === identity.playerId || cf.opponent?.playerId === identity.playerId;
      if (iInvolved) continue;
      const payout = BigInt(cf.result.payoutCC);
      if (payout < BIG_PUBLIC_WIN_THRESHOLD_CC) continue;
      const winnerName =
        cf.result.winnerId === cf.createdBy.playerId
          ? cf.createdBy.username
          : cf.opponent?.username ?? 'Bir oyuncu';
      toast(`${winnerName} · büyük kazanç`, {
        description: `+${formatCC(payout)} CC · ${cf.result.winnerSide}`,
      });
    }
  }, [snap, identity]);

  const create = useCallback(
    async (side: CoinflipSide, betCC: bigint) => {
      if (identity === null) return;
      if (betCC > balance) {
        setError('Yetersiz bakiye.');
        return;
      }
      setError(null);
      setCreating(true);
      const ok = debit(betCC);
      if (!ok) {
        setCreating(false);
        setError('Bakiye çekilemedi.');
        return;
      }
      try {
        const response = await fetch('/api/games/coinflip/create', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            playerId: identity.playerId,
            username: identity.username,
            side,
            betCC: betCC.toString(),
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Coinflip oluşturulamadı (${response.status})`);
        }
        toast.success('Coinflip oluşturuldu', {
          description: `${side} · ${formatCC(betCC)} CC · rakip bekleniyor`,
        });
      } catch (err) {
        credit(betCC);
        const msg = err instanceof Error ? err.message : 'Coinflip oluşturulamadı.';
        setError(msg);
        toast.error(msg);
      } finally {
        setCreating(false);
      }
    },
    [identity, balance, debit, credit],
  );

  const join = useCallback(
    async (cf: CoinflipSerialised) => {
      if (identity === null) return;
      const bet = BigInt(cf.betCC);
      if (bet > balance) {
        setError('Yetersiz bakiye.');
        toast.error('Yetersiz bakiye.');
        return;
      }
      setError(null);
      setBusyId(cf.id);
      const ok = debit(bet);
      if (!ok) {
        setBusyId(null);
        setError('Bakiye çekilemedi.');
        return;
      }
      try {
        const response = await fetch('/api/games/coinflip/join', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            playerId: identity.playerId,
            username: identity.username,
            coinflipId: cf.id,
          }),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? `Katılım reddedildi (${response.status})`);
        }
        toast(`Coinflip’e katıldın`, {
          description: `${cf.side === 'T' ? 'CT' : 'T'} · ${formatCC(bet)} CC`,
        });
      } catch (err) {
        credit(bet);
        const msg = err instanceof Error ? err.message : 'Katılım başarısız.';
        setError(msg);
        toast.error(msg);
      } finally {
        setBusyId(null);
      }
    },
    [identity, balance, debit, credit],
  );

  const onOpenDetail = useCallback((cf: CoinflipSerialised) => {
    setDetail(cf);
    setDetailOpen(true);
  }, []);

  const stats = useMemo(() => {
    if (snap === null)
      return {
        biggest: 0n,
        settledToday: 0,
      };
    const todayStart = startOfTodayMs();
    let biggest = 0n;
    let settledToday = 0;
    for (const cf of snap.recent) {
      if (cf.result === null) continue;
      const payout = BigInt(cf.result.payoutCC);
      if (payout > biggest) biggest = payout;
      if ((cf.settledAt ?? 0) >= todayStart) settledToday += 1;
    }
    return { biggest, settledToday };
  }, [snap]);

  const historyItems: HistoryStripItem[] = useMemo(() => {
    if (snap === null || identity === null) return [];
    return snap.recent
      .filter((cf) => cf.result !== null)
      .map((cf) => {
        const iAmCreator = cf.createdBy.playerId === identity.playerId;
        const iAmOpponent = cf.opponent?.playerId === identity.playerId;
        const involved = iAmCreator || iAmOpponent;
        const iWon = involved ? cf.result!.winnerId === identity.playerId : null;
        const winnerIsCreator = cf.result!.winnerId === cf.createdBy.playerId;
        return {
          coinflipId: cf.id,
          winnerSide: cf.result!.winnerSide,
          winnerUsername: winnerIsCreator
            ? cf.createdBy.username
            : cf.opponent?.username ?? 'Rakip',
          winnerId: cf.result!.winnerId,
          loserUsername: winnerIsCreator ? cf.opponent?.username ?? '—' : cf.createdBy.username,
          betCC: BigInt(cf.betCC),
          payoutCC: BigInt(cf.result!.payoutCC),
          iWon,
          endedAt: cf.settledAt ?? 0,
        };
      });
  }, [snap, identity]);

  const fightMs = snap?.timings?.fightMs ?? DEFAULT_FIGHT_MS;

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
            Coinflip · 1v1 · Beta
          </Badge>
          <ProvablyFairTag />
        </div>
      </div>

      <Card variant="solid" padding="sm" radius="md">
        <HistoryStrip rounds={historyItems} onSelect={(item) => {
          const cf = snap?.recent.find((c) => c.id === item.coinflipId);
          if (cf !== undefined) onOpenDetail(cf);
        }} />
      </Card>

      <StatsStrip
        openCount={snap?.open.length ?? 0}
        fightingCount={snap?.active.length ?? 0}
        settledToday={stats.settledToday}
        biggestPayoutCC={stats.biggest}
        hasMyActive={myActiveCoinflip !== null}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {myActiveCoinflip !== null && (myActiveCoinflip.state === 'fighting' || myActiveCoinflip.state === 'settled') && (
            <CoinflipFight
              cf={myActiveCoinflip}
              myPlayerId={identity?.playerId ?? null}
              fightDurationMs={fightMs}
            />
          )}

          <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            <TabButton active={tab === 'open'} onClick={() => setTab('open')} count={snap?.open.length ?? 0}>
              Açık
            </TabButton>
            <TabButton active={tab === 'fighting'} onClick={() => setTab('fighting')} count={snap?.active.length ?? 0} pulse>
              Aktif
            </TabButton>
            <TabButton active={tab === 'settled'} onClick={() => setTab('settled')} count={snap?.recent.length ?? 0}>
              Bitenler
            </TabButton>
          </div>

          <LobbyGrid
            tab={tab}
            open={snap?.open ?? []}
            active={snap?.active ?? []}
            recent={snap?.recent ?? []}
            myPlayerId={identity?.playerId ?? null}
            busyId={busyId}
            onJoin={join}
            onOpenDetail={onOpenDetail}
          />

          {error !== null && (
            <div className="rounded-[--radius-md] border border-[color:var(--color-system-red)]/40 bg-[color:var(--color-system-red)]/10 px-3 py-2 text-center text-sm text-[color:var(--color-system-red)]">
              {error}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <CreateForm
            balance={balance}
            disabled={identity === null}
            submitting={creating}
            onSubmit={create}
          />
          <YouCard identity={identity} balance={balance} />
          <PersonalStats />
        </div>
      </div>

      <RoundDetailModal open={detailOpen} onOpenChange={setDetailOpen} cf={detail} />
    </section>
  );
}

function TabButton({
  active,
  onClick,
  count,
  pulse,
  children,
}: {
  active: boolean;
  onClick: () => void;
  count: number;
  pulse?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-[--radius-sm] px-3 text-[12px] font-semibold transition ${
        active
          ? 'bg-[color:var(--color-accent)] text-white'
          : 'border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]'
      }`}
      aria-pressed={active}
    >
      {children}
      <span
        className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] tabular-nums ${
          active
            ? 'bg-white/20 text-white'
            : 'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-secondary)]'
        } ${pulse === true && count > 0 ? 'animate-pulse' : ''}`}
      >
        {count}
      </span>
    </button>
  );
}

function YouCard({ identity, balance }: { identity: CrashIdentity | null; balance: bigint }) {
  if (identity === null) return null;
  return (
    <Card variant="solid" padding="md" radius="lg" className="flex items-center gap-3">
      <Avatar seed={identity.playerId} name={identity.username} size={44} ring="accent" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-semibold text-[color:var(--color-label-primary)]">
          {identity.username}
        </div>
        <div className="text-[11px] text-[color:var(--color-label-secondary)]">Free Play oturumu</div>
      </div>
      <div className="text-right">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          Bakiye
        </div>
        <div className="text-[14px] font-semibold tabular-nums text-[color:var(--color-label-primary)]">
          {formatCC(balance)} CC
        </div>
      </div>
    </Card>
  );
}

function ProvablyFairTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-1.5 text-xs text-[color:var(--color-label-secondary)]">
      <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
      Provably Fair · ilk byte parite
    </span>
  );
}

function startOfTodayMs(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
