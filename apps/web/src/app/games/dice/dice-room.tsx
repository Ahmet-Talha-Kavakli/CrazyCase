'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Flame, ShieldCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import {
  DICE_MAX_TARGET,
  DICE_MIN_TARGET,
  diceMultiplier,
  diceProbability,
  floorMultiplier,
  type DiceDirection,
} from '@crazycase/game-dice';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/typography';
import { useWallet } from '@/lib/store';
import { useDiceStats, type DiceRoundStat } from '@/lib/dice-stats';
import { formatCC } from '@/lib/format';
import { DiceSlider, type RollPin } from './dice-slider';
import { BetPanel, type DicePhase } from './bet-panel';
import { HistoryStrip } from './history-strip';
import { PersonalStats } from './personal-stats';
import { RoundDetailModal } from './round-detail-modal';

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface RollResponse {
  roundId: string;
  nonce: number;
  betCC: string;
  target: number;
  direction: DiceDirection;
  roll: number;
  won: boolean;
  multiplier: number;
  probability: number;
  payoutCC: string;
  serverSeedHash: string;
  revealedServerSeed: string;
  clientSeed: string;
  rngRaw: string;
}

const DEFAULT_BET = '100';
const DEFAULT_TARGET = 50;
const DEFAULT_DIRECTION: DiceDirection = 'under';
const ROLL_ANIMATION_MS = 1500;
const AUTO_ROLL_DELAY_MS = 600;

export function DiceRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordWalletHistory = useWallet((s) => s.recordHistory);
  const recordDiceStat = useDiceStats((s) => s.recordRound);
  const history = useDiceStats((s) => s.rounds);

  const [session, setSession] = useState<Session | null>(null);
  const [betInput, setBetInput] = useState(DEFAULT_BET);
  const [target, setTarget] = useState<number>(DEFAULT_TARGET);
  const [direction, setDirection] = useState<DiceDirection>(DEFAULT_DIRECTION);
  const [phase, setPhase] = useState<DicePhase>('idle');
  const [pin, setPin] = useState<RollPin | null>(null);
  const [animatedRoll, setAnimatedRoll] = useState<number | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{
    won: boolean;
    payoutCC: bigint;
    betCC: bigint;
    multiplier: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedRound, setSelectedRound] = useState<DiceRoundStat | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Auto-roll state
  const [autoRollCount, setAutoRollCount] = useState(10);
  const [autoRollEnabled, setAutoRollEnabled] = useState(false);
  const [autoRollRemaining, setAutoRollRemaining] = useState(0);
  const autoRollRef = useRef({ enabled: false, remaining: 0 });

  const sessionRequested = useRef(false);

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/dice/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  const balance = BigInt(balanceCC);
  const previewMultiplier = useMemo(
    () => floorMultiplier(diceMultiplier(target, direction)),
    [target, direction],
  );
  const previewProbability = useMemo(
    () => diceProbability(target, direction) * 100,
    [target, direction],
  );

  // ── Roll ────────────────────────────────────────────────────────────────────

  const performRoll = useCallback(async (): Promise<RollResponse | null> => {
    if (session === null) return null;

    setError(null);
    const bet = parsePositiveBigInt(betInput);
    if (bet === null) {
      setError('Geçerli bir bahis miktarı gir.');
      return null;
    }
    if (bet < 10n) {
      setError('En düşük bahis 10 CC.');
      return null;
    }
    if (bet > balance) {
      setError('Yetersiz bakiye.');
      return null;
    }

    const debited = debit(bet);
    if (!debited) {
      setError('Bakiye çekilemedi.');
      return null;
    }

    setPhase('rolling');
    setLastOutcome(null);

    try {
      const response = await fetch('/api/games/dice/round/roll', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          betCC: bet.toString(),
          target,
          direction,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        credit(bet);
        setPhase('idle');
        throw new Error(data.error ?? `Roll reddedildi (${response.status})`);
      }
      const data = (await response.json()) as RollResponse;

      // Animate the counter for ROLL_ANIMATION_MS, then settle.
      await animateRoll(data.roll, setAnimatedRoll);

      const payout = BigInt(data.payoutCC);
      if (payout > 0n) credit(payout);

      setPin({
        key: data.roundId,
        roll: data.roll,
        won: data.won,
        bornAt: Date.now(),
      });
      setLastOutcome({
        won: data.won,
        payoutCC: payout,
        betCC: bet,
        multiplier: data.multiplier,
      });
      setPhase('settled');
      setSession((s) => (s !== null ? { ...s, nonce: data.nonce } : s));

      // Stats + history
      const stat: DiceRoundStat = {
        roundId: data.roundId,
        betCC: bet.toString(),
        payoutCC: data.payoutCC,
        multiplier: data.multiplier,
        probability: data.probability,
        target: data.target,
        direction: data.direction,
        roll: data.roll,
        won: data.won,
        serverSeedHash: data.serverSeedHash,
        revealedServerSeed: data.revealedServerSeed,
        clientSeed: data.clientSeed,
        nonce: data.nonce,
        rngRaw: data.rngRaw,
        endedAt: Date.now(),
      };
      recordDiceStat(stat);
      recordWalletHistory({
        roundId: `dice-${data.roundId}`,
        gameType: 'dice',
        caseName: 'Dice',
        wonSkinName: data.won
          ? `Win · ${data.multiplier.toFixed(2)}× · ${data.direction === 'under' ? '<' : '>'} ${data.target.toFixed(2)}`
          : `Loss · roll ${data.roll.toFixed(2)} · ${data.direction === 'under' ? '<' : '>'} ${data.target.toFixed(2)}`,
        wonSkinRarity: data.won ? 'covert' : 'classified',
        wonSkinPriceCC: data.payoutCC,
        costCC: bet.toString(),
        serverSeedHash: data.serverSeedHash,
        clientSeed: data.clientSeed,
        nonce: data.nonce,
        rngRaw: data.rngRaw,
        endedAt: Date.now(),
      });

      const net = payout - bet;
      if (data.won) {
        toast.success(`${data.multiplier.toFixed(2)}× · Kazandın`, {
          description: `+${formatCC(net)} CC (roll ${data.roll.toFixed(2)})`,
          icon: <Sparkles className="h-4 w-4 text-[color:var(--color-system-green)]" aria-hidden />,
        });
      } else {
        toast.error('Kaybettin', {
          description: `−${formatCC(bet)} CC (roll ${data.roll.toFixed(2)})`,
          icon: <Flame className="h-4 w-4 text-[color:var(--color-system-red)]" aria-hidden />,
        });
      }

      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zar atılamadı.');
      return null;
    }
  }, [session, betInput, balance, target, direction, debit, credit, recordDiceStat, recordWalletHistory]);

  const onRoll = useCallback(() => {
    if (phase === 'rolling' || autoRollEnabled) return;
    void performRoll();
  }, [phase, autoRollEnabled, performRoll]);

  // ── Auto-roll loop ──────────────────────────────────────────────────────────

  const stopAutoRoll = useCallback(() => {
    autoRollRef.current.enabled = false;
    autoRollRef.current.remaining = 0;
    setAutoRollEnabled(false);
    setAutoRollRemaining(0);
  }, []);

  const startAutoRoll = useCallback(async () => {
    if (session === null || autoRollEnabled || phase === 'rolling') return;
    if (autoRollCount < 1) return;
    autoRollRef.current = { enabled: true, remaining: autoRollCount };
    setAutoRollEnabled(true);
    setAutoRollRemaining(autoRollCount);

    while (autoRollRef.current.enabled && autoRollRef.current.remaining > 0) {
      const ok = await performRoll();
      if (ok === null) {
        // an error stopped us (e.g. bankroll exhausted)
        break;
      }
      autoRollRef.current.remaining -= 1;
      setAutoRollRemaining(autoRollRef.current.remaining);
      if (!autoRollRef.current.enabled || autoRollRef.current.remaining <= 0) break;
      await sleep(AUTO_ROLL_DELAY_MS);
    }
    stopAutoRoll();
  }, [session, autoRollEnabled, phase, autoRollCount, performRoll, stopAutoRoll]);

  const onAutoRollToggle = useCallback(() => {
    if (autoRollEnabled) stopAutoRoll();
    else void startAutoRoll();
  }, [autoRollEnabled, stopAutoRoll, startAutoRoll]);

  // ── Render helpers ──────────────────────────────────────────────────────────

  const bigDisplay = useMemo(() => {
    if (phase === 'rolling' && animatedRoll !== null) {
      return { value: animatedRoll.toFixed(2), tone: 'pending' as const };
    }
    if (pin !== null) {
      return { value: pin.roll.toFixed(2), tone: pin.won ? ('win' as const) : ('loss' as const) };
    }
    return { value: '00.00', tone: 'idle' as const };
  }, [phase, animatedRoll, pin]);

  const overlayLabel =
    phase === 'rolling'
      ? 'ZAR DÖNÜYOR'
      : pin !== null
        ? pin.won
          ? `KAZANDIN · ${lastOutcome?.multiplier.toFixed(2)}×`
          : 'KAYBETTIN'
        : 'ZARI AT';

  const overlayColor =
    phase === 'rolling'
      ? 'var(--color-label-secondary)'
      : pin !== null
        ? pin.won
          ? 'var(--color-system-green)'
          : 'var(--color-system-red)'
        : 'var(--color-label-secondary)';

  return (
    <section className="space-y-4">
      <style>{`
        @keyframes dice-pop {
          0%   { transform: scale(0.7); opacity: 0; }
          70%  { transform: scale(1.06); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes dice-pulse-num {
          0% { transform: scale(1); }
          40% { transform: scale(1.06); }
          100% { transform: scale(1); }
        }
        .dice-num {
          animation: dice-pulse-num 240ms ease-out;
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
            Dice · Hi-Lo · Beta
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
          <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-[1.2fr_1fr] md:items-center">
            {/* Slider centerpiece */}
            <div className="min-w-0">
              <DiceSlider
                target={target}
                direction={direction}
                onTargetChange={setTarget}
                onDirectionChange={setDirection}
                pin={pin}
                locked={phase === 'rolling' || autoRollEnabled}
              />
              <div className="mt-2 text-center text-[11px] text-[color:var(--color-label-tertiary)]">
                Tutamacı sürükle · ok tuşları (Shift büyük adım) · uçlara Home/End
              </div>
            </div>

            {/* Big roll display */}
            <div className="flex flex-col items-center justify-center gap-1 text-center md:items-start md:text-left">
              <div
                className="text-[10px] font-semibold uppercase tracking-[0.3em]"
                style={{ color: overlayColor }}
              >
                {overlayLabel}
              </div>
              <div
                key={bigDisplay.value + bigDisplay.tone}
                className="dice-num font-bold tabular-nums"
                style={{
                  fontSize: 'clamp(48px, 9vw, 88px)',
                  lineHeight: 1,
                  color:
                    bigDisplay.tone === 'win'
                      ? 'var(--color-system-green)'
                      : bigDisplay.tone === 'loss'
                        ? 'var(--color-system-red)'
                        : 'var(--color-label-primary)',
                  textShadow:
                    bigDisplay.tone === 'win'
                      ? '0 0 60px var(--color-system-green)44'
                      : bigDisplay.tone === 'loss'
                        ? '0 0 60px var(--color-system-red)44'
                        : '0 0 60px var(--color-accent)44',
                }}
              >
                {bigDisplay.value}
              </div>

              <div className="mt-3 rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-2 text-[12px] tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="text-[color:var(--color-label-tertiary)]">Pick:</span>
                  <span className="font-semibold text-[color:var(--color-label-primary)]">
                    {direction === 'under' ? '< ' : '> '}
                    {target.toFixed(2)}
                  </span>
                  <span className="mx-1 text-[color:var(--color-label-tertiary)]">·</span>
                  <span className="font-semibold text-[color:var(--color-accent)]">
                    {previewMultiplier.toFixed(2)}×
                  </span>
                  <span className="mx-1 text-[color:var(--color-label-tertiary)]">·</span>
                  <span className="font-semibold text-[color:var(--color-system-green)]">
                    {previewProbability.toFixed(2)}%
                  </span>
                </div>
              </div>

              {lastOutcome !== null && phase === 'settled' && (
                <div
                  className="mt-1 inline-flex items-center gap-1.5 text-[12px]"
                  style={{
                    color: lastOutcome.won
                      ? 'var(--color-system-green)'
                      : 'var(--color-system-red)',
                  }}
                >
                  {lastOutcome.won ? (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden /> +
                      {formatCC(lastOutcome.payoutCC - lastOutcome.betCC)} CC
                    </>
                  ) : (
                    <>
                      <Flame className="h-3.5 w-3.5" aria-hidden /> −{formatCC(lastOutcome.betCC)} CC
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <BetPanel
            phase={phase}
            betInput={betInput}
            onBetChange={setBetInput}
            onRoll={onRoll}
            balance={balance}
            sessionReady={session !== null}
            autoRollEnabled={autoRollEnabled}
            autoRollRemaining={autoRollRemaining}
            autoRollCount={autoRollCount}
            onAutoRollCountChange={setAutoRollCount}
            onAutoRollToggle={onAutoRollToggle}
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
        <span className="ml-2 text-[12px] font-medium text-[color:var(--color-label-tertiary)]">
          CC
        </span>
      </div>
      <div className="mt-1 text-[11px] text-[color:var(--color-label-tertiary)]">
        Free Play oturumu · bakiye lokal olarak saklanır
      </div>
    </Card>
  );
}

/**
 * Animate a counter that "spins" from a noisy starting value toward the true
 * roll result. ~1.5s total, with deceleration in the last 400ms.
 */
async function animateRoll(target: number, setValue: (v: number | null) => void): Promise<void> {
  const start = performance.now();
  const duration = ROLL_ANIMATION_MS;
  return new Promise((resolve) => {
    function frame() {
      const t = Math.min(1, (performance.now() - start) / duration);
      // Smooth approach: spend the first 70% jittering, then ease into the final value.
      if (t < 0.7) {
        // pseudo-noise drawn from a deterministic-ish jittered uniform
        const jitter = Math.random() * 100;
        setValue(jitter);
        requestAnimationFrame(frame);
      } else {
        const approach = (t - 0.7) / 0.3; // 0 → 1
        const eased = 1 - Math.pow(1 - approach, 3); // ease-out cubic
        // interpolate between a "near" jitter and the target
        const last = target * eased + Math.random() * 100 * (1 - eased);
        setValue(last);
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          setValue(target);
          // Let the final value linger for a beat so the user sees the result
          // before the pin/big-display take over.
          setTimeout(() => {
            setValue(null);
            resolve();
          }, 120);
        }
      }
    }
    requestAnimationFrame(frame);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

// Re-export constants for any callers wanting to introspect (kept symbol stable).
export const DICE_BOUNDS = { min: DICE_MIN_TARGET, max: DICE_MAX_TARGET };
