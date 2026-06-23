'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, Bot, Check, Copy, Crown, Eye, Loader2, Lock, Trophy, Users, Volume2, VolumeX, X,
} from 'lucide-react';
import { formatUsd } from '@/lib/format';
import type { BattleSerialised, TIMINGS as TimingsT } from '@/lib/case-battle-room';
import { CaseArt } from '../../case-opening/case-art';
import { RARITY_GLOW_RGB } from '../../case-opening/rarity';
import { getMuted, setMuted, unlockAudio } from '../../case-opening/case-audio';
import { BattleReel } from './battle-reel';
import { BotPicker } from './bot-picker';

interface Props {
  initialBattle: BattleSerialised;
  timings: typeof TimingsT;
}

export function MatchRoom({ initialBattle, timings }: Props) {
  const router = useRouter();
  const [battle, setBattle] = useState<BattleSerialised>(initialBattle);
  const [now, setNow] = useState<number>(Date.now());
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [botPickerOpen, setBotPickerOpen] = useState(false);
  const [muted, setMutedState] = useState(true);

  // Hydrate mute pref
  useEffect(() => { setMutedState(getMuted()); }, []);

  /* ─────── Spectator heartbeat ───────
   * Generate a per-tab session id (kept in sessionStorage so refresh keeps the
   * same id), POST it to /watch on mount and every 3s. The server counts
   * unique sessions seen in the last 5s as the live spectator count.
   */
  useEffect(() => {
    let sid: string;
    try {
      const key = 'cc-cb-sid';
      sid = window.sessionStorage.getItem(key) ?? '';
      if (sid === '') {
        sid = `s-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
        window.sessionStorage.setItem(key, sid);
      }
    } catch {
      sid = `s-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    }
    const ping = () => {
      void fetch(`/api/games/case-battles/match/${battle.id}/watch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid }),
        keepalive: true,
      }).catch(() => { /* ignore */ });
    };
    ping();
    const h = window.setInterval(ping, 3_000);
    return () => window.clearInterval(h);
  }, [battle.id]);

  // Unlock audio on first interaction. Browsers gate AudioContext on a user
  // gesture; this primes the cache so the first sfx call isn't silent.
  useEffect(() => {
    const onFirst = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', onFirst);
      window.removeEventListener('keydown', onFirst);
    };
    window.addEventListener('pointerdown', onFirst);
    window.addEventListener('keydown', onFirst);
    return () => {
      window.removeEventListener('pointerdown', onFirst);
      window.removeEventListener('keydown', onFirst);
    };
  }, []);

  // State polling — fast while in motion, lazy when settled.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch(`/api/games/case-battles/match/${battle.id}/state`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { battle: BattleSerialised };
        if (!cancelled) setBattle(data.battle);
      } catch { /* network blip — ignore */ }
    };
    const pollMs = battle.state === 'settled' || battle.state === 'archived' ? 3_000 : 500;
    const handle = window.setInterval(run, pollMs);
    return () => { cancelled = true; window.clearInterval(handle); };
  }, [battle.id, battle.state]);

  // RAF clock for countdown + reel progress.
  useEffect(() => {
    let raf: number | null = null;
    const step = () => { setNow(Date.now()); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => { if (raf !== null) cancelAnimationFrame(raf); };
  }, []);

  const layout = useMemo(() => battle.teamOf, [battle.teamOf]);
  const slots = battle.slotCount;
  const participantsBySlot = useMemo(() => {
    const map = new Map<number, typeof battle.participants[number]>();
    for (const p of battle.participants) map.set(p.slot, p);
    return map;
  }, [battle.participants]);

  // Animation timeline
  const animStart = battle.animatingStartedAt ?? 0;
  const roundPeriod = timings.roundSpinMs + timings.roundPauseMs;
  const inMotion = battle.state === 'animating' || battle.state === 'settled' || battle.state === 'archived';
  const elapsedAnim = inMotion ? now - animStart : -1;
  const currentRoundIdx = elapsedAnim < 0
    ? -1
    : Math.min(battle.rounds.length - 1, Math.floor(elapsedAnim / roundPeriod));

  // Cumulative totals per slot, counting only rounds whose reel has snapped.
  const liveTotals = useMemo(() => {
    const totals: bigint[] = new Array(slots).fill(0n);
    if (!inMotion) return totals;
    for (let i = 0; i < battle.rounds.length; i++) {
      const snappedByNow = animStart + i * roundPeriod + timings.roundSpinMs <= now;
      if (!snappedByNow) continue;
      const r = battle.rounds[i]!;
      for (const p of r.pulls) totals[p.slot] = (totals[p.slot] ?? 0n) + BigInt(p.valueCC);
    }
    return totals;
  }, [battle.rounds, inMotion, now, animStart, roundPeriod, timings.roundSpinMs, slots]);

  const allReelsDone =
    inMotion && battle.rounds.length > 0 &&
    now >= animStart + (battle.rounds.length - 1) * roundPeriod + timings.roundSpinMs;

  const showResultOverlay = battle.state === 'settled' || battle.state === 'archived';
  const winningSlots = new Set(battle.winningSlots);

  /**
   * Per-slot live rank state used to colour the slot card:
   *   leading  — uniquely on top (green, except after settle where winners go gold)
   *   tied     — sharing the top with another slot (yellow / gold)
   *   trailing — not on top (red)
   *   neutral  — no progress yet / pre-animation (default border)
   *
   * In Crazy mode "best" is the *lowest* total, so we invert the comparator.
   *
   * Once settled, the colour is fully driven by winningSlots (gold for winners,
   * red for losers) so post-game state matches the actual payout — the slot
   * with the highest live total isn't necessarily the winner under Terminal mode.
   */
  type SlotState = 'leading' | 'tied' | 'trailing' | 'neutral';
  const liveStateBySlot = useMemo<SlotState[]>(() => {
    const out: SlotState[] = new Array(slots).fill('neutral');
    if (battle.state === 'open' || battle.state === 'countdown') return out;

    // Post-settle: drive by actual winning slots.
    if (showResultOverlay) {
      const tieAtTop = battle.winningSlots.length > 1;
      for (let s = 0; s < slots; s++) {
        if (winningSlots.has(s)) out[s] = tieAtTop ? 'tied' : 'leading';
        else out[s] = participantsBySlot.has(s) ? 'trailing' : 'neutral';
      }
      return out;
    }

    // Mid-animation: rank by liveTotals using mode-aware comparator.
    const present = liveTotals.some((t) => t > 0n);
    if (!present) return out;

    const isCrazy = battle.mode === 'crazy';
    let bestVal = isCrazy ? -1n : -1n;
    // Initialise with the first slot's total — bigint min isn't a thing.
    bestVal = liveTotals[0] ?? 0n;
    for (let s = 1; s < slots; s++) {
      const v = liveTotals[s] ?? 0n;
      if ((isCrazy && v < bestVal) || (!isCrazy && v > bestVal)) bestVal = v;
    }

    let topCount = 0;
    for (let s = 0; s < slots; s++) {
      if ((liveTotals[s] ?? 0n) === bestVal) topCount += 1;
    }
    for (let s = 0; s < slots; s++) {
      const v = liveTotals[s] ?? 0n;
      if (v === bestVal) out[s] = topCount > 1 ? 'tied' : 'leading';
      else out[s] = 'trailing';
    }
    return out;
  }, [
    battle.state, battle.mode, battle.winningSlots,
    liveTotals, showResultOverlay, slots, winningSlots, participantsBySlot,
  ]);

  // Countdown audio — tick every 1s during countdown, win fanfare on settle.
  const lastTickSecRef = useRef<number>(-1);
  const fanfareFiredRef = useRef(false);
  useEffect(() => {
    if (battle.state === 'countdown' && battle.countdownStartedAt !== null) {
      const remaining = Math.ceil(Math.max(0, timings.countdownMs - (now - battle.countdownStartedAt)) / 1000);
      if (remaining !== lastTickSecRef.current && remaining > 0 && remaining <= 3) {
        lastTickSecRef.current = remaining;
        // Reuse the spinStart sample at higher pitch as a countdown beep.
        import('../../case-opening/case-audio').then((m) => {
          // tick-like beep
          (m as unknown as { sfxClick?: () => void }).sfxClick?.();
        });
      }
    } else {
      lastTickSecRef.current = -1;
    }

    if (showResultOverlay && !fanfareFiredRef.current) {
      fanfareFiredRef.current = true;
      // Winner fanfare: the high-tier reveal sample.
      import('../../case-opening/case-audio').then((m) => {
        m.sfxReveal('covert');
      });
    }
  }, [battle.state, battle.countdownStartedAt, now, timings.countdownMs, showResultOverlay]);

  // Actions
  const callAction = useCallback(async (
    endpoint: string,
    body: Record<string, unknown>,
    label: string,
  ): Promise<boolean> => {
    setActionBusy(label);
    setActionError(null);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { battle?: BattleSerialised; error?: string };
      if (!res.ok) { setActionError(data.error ?? 'İşlem başarısız.'); return false; }
      if (data.battle) setBattle(data.battle);
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Ağ hatası.');
      return false;
    } finally {
      setActionBusy(null);
    }
  }, []);

  const onJoin = () => callAction('/api/games/case-battles/lobby/join', { battleId: battle.id }, 'join');

  const handleBotPick = async (preferredName: string | undefined) => {
    const ok = await callAction(
      '/api/games/case-battles/lobby/add-bot',
      preferredName !== undefined ? { battleId: battle.id, preferredName } : { battleId: battle.id },
      'bot',
    );
    if (ok) setBotPickerOpen(false);
  };

  const onCancel = async () => {
    const ok = await callAction('/api/games/case-battles/lobby/cancel', { battleId: battle.id }, 'cancel');
    if (ok) router.push('/games/case-battles');
  };

  const copyInvite = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard?.writeText(window.location.href).then(() => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1500);
    });
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) unlockAudio();
  };

  const colsClass =
    slots === 2 ? 'grid-cols-1 md:grid-cols-2' :
    slots === 3 ? 'grid-cols-1 md:grid-cols-3' :
    slots === 4 ? 'grid-cols-2 lg:grid-cols-4' :
    'grid-cols-2 lg:grid-cols-3';

  return (
    <div className="flex flex-col gap-5 p-[18px_24px_28px]">
      {/* ─────── Top bar — arena backdrop image + cinematic glow ─────── */}
      <header
        className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[18px] border p-4 sm:p-5"
        style={{
          borderColor: 'var(--color-border-default)',
          background: 'var(--color-surface-primary)',
        }}
      >
        {/* AI-generated arena backdrop */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/scenes/arena-backdrop.jpg"
          alt=""
          aria-hidden
          className="absolute inset-0 size-full object-cover opacity-40"
          loading="lazy"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, var(--color-surface-primary) 0%, color-mix(in srgb, var(--color-surface-primary) 60%, transparent) 40%, color-mix(in srgb, var(--color-surface-primary) 78%, transparent) 100%)',
          }}
          aria-hidden
        />

        <div className="relative z-[1] flex items-center gap-3">
          <Link
            href="/games/case-battles"
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border px-3 text-[12px] font-semibold backdrop-blur-md transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            style={{
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-secondary)',
              background: 'color-mix(in srgb, var(--color-surface-tertiary) 70%, transparent)',
            }}
          >
            <ArrowLeft size={14} /> Lobby
          </Link>
          <div className="flex items-baseline gap-4">
            <div
              className="uppercase leading-none"
              style={{
                color: 'var(--color-label-primary)',
                fontFamily: 'var(--font-display), sans-serif',
                fontWeight: 700,
                fontSize: 38,
                letterSpacing: '0.02em',
                textShadow: '0 2px 12px rgba(0,0,0,0.45)',
              }}
            >
              {battle.format.toUpperCase()}
            </div>
            <div className="text-[14px] font-bold uppercase tracking-[0.10em]" style={{ color: 'var(--color-label-tertiary)' }}>
              {modeText(battle.mode)}
            </div>
            <div
              className="ml-2 inline-flex items-baseline gap-1 rounded-[10px] px-3 py-1.5 text-[22px] font-extrabold leading-none tabular-nums"
              style={{
                background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                color: '#fff',
                boxShadow: '0 4px 14px rgba(22,163,74,0.35)',
              }}
            >
              {/* Pot = açılan tüm skinlerin canlı toplamı. Battle bittikten sonra
                  perWinnerPayoutCC × kazanan sayısı (yani aynı skin pot'una)
                  eşit. Battle başlamadan önce 0$ gözükür ki yanıltıcı olmasın. */}
              {(() => {
                if (showResultOverlay) {
                  // Settle: pot = kazanan sayısı × payout (skin pot'u toplam)
                  const winners = battle.winningSlots.length || 1;
                  return formatUsd(BigInt(battle.perWinnerPayoutCC ?? '0') * BigInt(winners));
                }
                const skinPot = liveTotals.reduce((a, b) => a + b, 0n);
                return formatUsd(skinPot);
              })()}
              <span className="text-[10px] font-bold uppercase tracking-[0.08em] opacity-80">pot</span>
            </div>
          </div>
        </div>

        <div className="relative z-[1] flex items-center gap-2">
          {battle.spectatorCount > 0 && (
            <div
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-bold tabular-nums"
              style={{
                borderColor: 'var(--color-border-default)',
                color: 'var(--color-label-secondary)',
                background: 'var(--color-surface-primary)',
              }}
              title="Şu an izleyen"
            >
              <Eye size={13} />
              {battle.spectatorCount}
            </div>
          )}
          <PhaseBadge battle={battle} now={now} timings={timings} />
          <button
            type="button"
            onClick={copyInvite}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[12px] font-semibold transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            style={{ borderColor: 'var(--color-border-default)', color: 'var(--color-label-secondary)' }}
          >
            {linkCopied ? <Check size={12} /> : <Copy size={12} />}
            {linkCopied ? 'Kopyalandı' : 'Davet linki'}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex size-9 items-center justify-center rounded-[10px] border transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            style={{ borderColor: 'var(--color-border-default)', color: 'var(--color-label-secondary)' }}
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>
      </header>

      {/* ─────── Result overlay (top — between bar and strip when settled) ─────── */}
      {showResultOverlay && <ResultOverlay battle={battle} />}

      {/* ─────── Case strip ─────── */}
      <CaseStrip
        battle={battle}
        currentRoundIdx={currentRoundIdx}
        allReelsDone={allReelsDone}
      />

      {/* ─────── Player panels ─────── */}
      <div className={`grid gap-3 ${colsClass}`}>
        {Array.from({ length: slots }, (_, slot) => {
          const p = participantsBySlot.get(slot);
          const total = liveTotals[slot] ?? 0n;
          const slotState = liveStateBySlot[slot] ?? 'neutral';
          const isFinalWinner = showResultOverlay && winningSlots.has(slot);
          const team = layout[slot] ?? 0;

          // Colour tokens per state — kept inline so they're trivially scannable.
          // After-settle winners use gold (more dopaminergic than green) per request.
          const stateColours = {
            leading:  { border: '#22c55e', glow: 'rgba(34,197,94,0.22)',  text: '#22c55e' },
            tied:     { border: '#eab308', glow: 'rgba(234,179,8,0.22)',  text: '#eab308' },
            trailing: { border: '#ef4444', glow: 'rgba(239,68,68,0.18)',  text: '#ef4444' },
            neutral:  { border: 'var(--color-border-default)', glow: 'transparent', text: 'var(--color-label-primary)' },
          } as const;
          const finalGold = { border: '#facc15', glow: 'rgba(250,204,21,0.32)', text: '#facc15' };
          const sc = isFinalWinner ? finalGold : stateColours[slotState];

          const currentRound = currentRoundIdx >= 0 ? battle.rounds[currentRoundIdx] : undefined;
          const currentPull = currentRound?.pulls.find((x) => x.slot === slot);
          const reelStart = currentRound?.startsAt ?? Number.MAX_SAFE_INTEGER;

          // Prior pulls strip (rounds before current).
          const priorPulls: Array<{
            roundNumber: number; valueCC: string; skinName: string;
            skinImageUrl: string | null; skinRarity: string;
          }> = [];
          for (let r = 0; r < battle.rounds.length; r++) {
            if (r >= currentRoundIdx) break;
            const round = battle.rounds[r]!;
            const pull = round.pulls.find((x) => x.slot === slot);
            if (!pull) continue;
            priorPulls.push({
              roundNumber: round.roundNumber,
              valueCC: pull.valueCC,
              skinName: pull.skinName,
              skinImageUrl: pull.skinImageUrl,
              skinRarity: pull.skinRarity,
            });
          }

          return (
            <div
              key={slot}
              className="relative flex flex-col gap-3 rounded-[14px] border p-3 transition-all"
              style={{
                background: 'var(--color-surface-primary)',
                borderColor: sc.border,
                boxShadow: slotState === 'neutral' && !isFinalWinner
                  ? 'none'
                  : `0 0 0 1px ${sc.border}, 0 8px 24px ${sc.glow}`,
                transform: isFinalWinner ? 'translateY(-3px)' : 'translateY(0)',
                animation: isFinalWinner ? 'cb-winner-pop 1.4s ease-out 1 both' : undefined,
              }}
            >
              {/* Konfeti tek seferlik patlar — sonsuz değil */}
              {isFinalWinner && <ConfettiRain />}
              {/* Header: player */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <SlotAvatar p={p} team={team} />
                  <div>
                    <div className="text-[13px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
                      {p ? p.username : 'Boş slot'}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.06em]" style={{ color: 'var(--color-label-tertiary)' }}>
                      Slot #{slot + 1} · Takım {team + 1}
                    </div>
                  </div>
                </div>
                {isFinalWinner && (
                  <Crown
                    size={22}
                    style={{
                      color: sc.text,
                      filter: `drop-shadow(0 0 6px ${sc.text})`,
                      animation: 'cb-crown-spin 2.2s ease-in-out infinite',
                    }}
                  />
                )}
              </div>

              {/* Reel area */}
              {p === undefined ? (
                <EmptySlotPanel />
              ) : currentPull && inMotion ? (
                <BattleReel
                  pull={currentPull}
                  startsAt={reelStart}
                  durationMs={timings.roundSpinMs}
                  compact={slots >= 4}
                  drivesAudio={slot === 0}
                />
              ) : (
                <ReadyPanel state={battle.state} now={now} countdownStartedAt={battle.countdownStartedAt} timings={timings} />
              )}

              {/* Running total */}
              <div
                className="flex items-center justify-between rounded-[8px] border px-3 py-2"
                style={{
                  borderColor: 'var(--color-border-default)',
                  background: 'var(--color-surface-tertiary)',
                }}
              >
                <span
                  className="text-[10px] font-bold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--color-label-tertiary)' }}
                >
                  Toplam
                </span>
                <span
                  key={total.toString()}
                  className="text-[16px] font-extrabold tabular-nums"
                  style={{
                    color: sc.text,
                    animation: 'cb-total-bump 320ms ease-out',
                  }}
                >
                  {formatUsd(total)}
                </span>
              </div>

              {/* Prior pulls — full grid, all rounds visible. Card grows downward. */}
              {priorPulls.length > 0 && (
                <div
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${slots >= 4 ? 3 : 4}, minmax(0, 1fr))` }}
                >
                  {priorPulls.map((pp, i) => {
                    const rgb = RARITY_GLOW_RGB[pp.skinRarity as keyof typeof RARITY_GLOW_RGB] ?? '120,120,120';
                    const color = (RARITY_GLOW_RGB as Record<string, string>)[pp.skinRarity]
                      ? `rgb(${rgb})`
                      : 'var(--color-label-secondary)';
                    return (
                      <div
                        key={`${pp.roundNumber}-${i}`}
                        className="flex flex-col items-center gap-1 rounded-[8px] border p-1.5"
                        style={{
                          background: `linear-gradient(180deg, rgba(${rgb},0.14) 0%, var(--color-surface-tertiary) 80%)`,
                          borderColor: `rgba(${rgb},0.35)`,
                          // Top rarity stripe
                          boxShadow: `inset 0 2px 0 0 ${color}`,
                        }}
                        title={`#${pp.roundNumber} · ${pp.skinName}`}
                      >
                        {pp.skinImageUrl !== null && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={pp.skinImageUrl}
                            alt=""
                            className="h-10 w-full object-contain"
                          />
                        )}
                        <div
                          className="w-full truncate text-center text-[9px] font-semibold"
                          style={{ color: 'var(--color-label-secondary)' }}
                        >
                          {pp.skinName}
                        </div>
                        <div
                          className="text-[10px] font-extrabold tabular-nums"
                          style={{ color: 'var(--color-label-primary)' }}
                        >
                          {formatUsd(BigInt(pp.valueCC))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ─────── Action bar (open state only) ─────── */}
      {battle.state === 'open' && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border p-4"
          style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}
        >
          <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--color-label-secondary)' }}>
            <Users size={14} />
            <span className="font-bold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
              {battle.participants.length}/{slots}
            </span>
            <span>dolu · Giriş {formatUsd(BigInt(battle.buyInCC))}</span>
            {battle.isPrivate && (
              <span className="ml-2 inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--color-label-tertiary)' }}>
                <Lock size={11} /> Davet
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <ActionBtn variant="secondary" onClick={() => setBotPickerOpen(true)} loading={actionBusy === 'bot'}>
              <Bot size={14} /> Bot Çağır
            </ActionBtn>
            <ActionBtn variant="primary" onClick={onJoin} loading={actionBusy === 'join'}>
              Katıl · {formatUsd(BigInt(battle.buyInCC))}
            </ActionBtn>
            <ActionBtn variant="ghost" onClick={onCancel} loading={actionBusy === 'cancel'}>
              <X size={14} /> İptal
            </ActionBtn>
          </div>
        </div>
      )}

      {actionError !== null && (
        <div
          className="rounded-[10px] border px-3 py-2 text-[12px] font-semibold"
          style={{
            borderColor: 'var(--color-system-red)',
            color: 'var(--color-system-red)',
            background: 'rgba(255,69,58,0.08)',
          }}
        >
          {actionError}
        </div>
      )}

      {/* ─────── Bot picker drawer ─────── */}
      {botPickerOpen && (
        <BotPicker
          takenNames={new Set(battle.participants.map((p) => p.username))}
          busy={actionBusy === 'bot'}
          onClose={() => setBotPickerOpen(false)}
          onPick={handleBotPick}
        />
      )}

      <style jsx global>{`
        @keyframes cb-total-bump {
          0% { transform: scale(1); }
          50% { transform: scale(1.18); }
          100% { transform: scale(1); }
        }
        @keyframes cb-current-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(0,122,255,0.0); }
          50% { box-shadow: 0 0 0 6px rgba(0,122,255,0.18); }
        }
        @keyframes cb-result-rise {
          0% { opacity: 0; transform: translateY(20px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes cb-crown-spin {
          0%, 100% { transform: rotate(-8deg) scale(1); }
          50%      { transform: rotate(8deg)  scale(1.15); }
        }
        @keyframes cb-confetti-fall {
          0%   { transform: translate3d(var(--dx,0), -10px, 0) rotate(0deg); opacity: 0; }
          10%  { opacity: 1; }
          100% { transform: translate3d(calc(var(--dx,0) + var(--drift,0px)), 420px, 0) rotate(var(--spin,720deg)); opacity: 0.85; }
        }
        /* Tek seferlik konfeti patlaması — kazanma anında oynar, 1.8s sonra biter */
        @keyframes cb-confetti-burst {
          0%   { transform: translate3d(var(--dx,0), -10px, 0) rotate(0deg); opacity: 0; }
          8%   { opacity: 1; }
          90%  { opacity: 0.9; }
          100% { transform: translate3d(calc(var(--dx,0) + var(--drift,0px)), 380px, 0) rotate(var(--spin,720deg)); opacity: 0; }
        }
        @keyframes cb-winner-pop {
          0%   { transform: translateY(-3px) scale(1); }
          18%  { transform: translateY(-10px) scale(1.045); }
          38%  { transform: translateY(-3px) scale(1); }
          55%  { transform: translateY(-8px) scale(1.03); }
          80%  { transform: translateY(-3px) scale(1); }
          100% { transform: translateY(-3px) scale(1); }
        }
        /* Üst kasa şeridinde scroll geçişlerinde anlık beliren scrollbar'ı gizle */
        .cb-case-strip::-webkit-scrollbar { display: none; height: 0; width: 0; }
      `}</style>
    </div>
  );
}

/* ─────── Case strip — big CaseArt rendering ─────── */

function CaseStrip({
  battle,
  currentRoundIdx,
  allReelsDone,
}: {
  battle: BattleSerialised;
  currentRoundIdx: number;
  allReelsDone: boolean;
}) {
  // Manual scroll — scrollIntoView() bubbles up to the document and yanks the
  // whole page, then bounces back as the user scrolls down. We compute the
  // child's offset within the container and call scrollTo() with `block: nearest`
  // semantics (i.e. don't touch vertical scroll at all).
  const containerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (currentRoundIdx < 0) return;
    const container = containerRef.current;
    if (!container) return;
    const child = container.children[currentRoundIdx] as HTMLElement | undefined;
    if (!child) return;
    const targetLeft = child.offsetLeft - (container.clientWidth - child.clientWidth) / 2;
    container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [currentRoundIdx]);

  return (
    <div className="overflow-hidden">
      <div
        ref={containerRef}
        className="cb-case-strip flex items-stretch gap-2 overflow-x-auto pb-1"
        style={{ scrollbarWidth: 'none' }}
      >
        {battle.cases.map((c, i) => {
          const isDone = currentRoundIdx > i || (currentRoundIdx === i && allReelsDone);
          const isCurrent = currentRoundIdx === i && battle.state === 'animating' && !allReelsDone;
          const topRgb =
            c.topItem && (RARITY_GLOW_RGB as Record<string, string>)[c.topItem.rarity]
              ? (RARITY_GLOW_RGB as Record<string, string>)[c.topItem.rarity]!
              : '120,120,120';
          return (
            <div
              key={`${c.caseId}-${i}`}
              className="relative flex shrink-0 flex-col items-center gap-0.5 rounded-[10px] border p-1.5 transition-all"
              style={{
                borderColor: isCurrent ? 'var(--color-accent)' : 'var(--color-border-default)',
                background: isCurrent ? 'rgba(0,122,255,0.08)' : 'var(--color-surface-primary)',
                opacity: isDone ? 0.45 : 1,
                width: 84,
                animation: isCurrent ? 'cb-current-pulse 1.4s ease-in-out infinite' : undefined,
              }}
            >
              <div
                className="text-[9px] font-bold tabular-nums leading-none"
                style={{ color: isCurrent ? 'var(--color-accent)' : 'var(--color-label-tertiary)' }}
              >
                {i + 1}/{battle.cases.length}
              </div>
              <div className="relative flex h-[58px] w-full items-center justify-center">
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(ellipse 70% 60% at 50% 45%, rgba(${topRgb},0.28) 0%, transparent 70%)`,
                  }}
                  aria-hidden
                />
                <CaseArt
                  imageUrl={c.caseImageUrl}
                  name={c.caseName}
                  colorTheme={c.colorTheme}
                  overlayImageUrl={c.topItem?.imageUrl ?? null}
                  overlayName={c.topItem?.name ?? null}
                  topRgb={topRgb}
                  overlayMaxHeight={34}
                  overlayMaxWidthPct={58}
                />
              </div>
              <div
                className="truncate text-[9px] font-bold tabular-nums leading-none"
                style={{ color: 'var(--color-label-secondary)' }}
              >
                {formatUsd(BigInt(c.priceCC))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PhaseBadge({ battle, now, timings }: {
  battle: BattleSerialised; now: number; timings: typeof TimingsT;
}) {
  let label = '';
  let color = 'var(--color-accent)';
  if (battle.state === 'open') {
    label = 'Slot bekliyor';
    color = 'var(--color-system-orange)';
  } else if (battle.state === 'countdown') {
    const remaining = Math.max(0, timings.countdownMs - (now - (battle.countdownStartedAt ?? now)));
    label = `Başlıyor ${(remaining / 1000).toFixed(1)}s`;
    color = 'var(--color-system-blue)';
  } else if (battle.state === 'animating') {
    label = 'Açılıyor';
    color = 'var(--color-system-blue)';
  } else if (battle.state === 'settled' || battle.state === 'archived') {
    label = 'Bitti';
    color = 'var(--color-system-green)';
  }
  return (
    <div
      className="inline-flex h-9 items-center gap-2 rounded-[10px] border px-3 text-[12px] font-bold uppercase tracking-[0.06em]"
      style={{ borderColor: color, color }}
    >
      <span className="size-1.5 rounded-full" style={{ background: color }} />
      {label}
    </div>
  );
}

function SlotAvatar({ p, team }: {
  p: BattleSerialised['participants'][number] | undefined;
  team: number;
}) {
  const teamColor = ['#0a84ff', '#ff6b35', '#30d158', '#bf5af2', '#ffd60a', '#ff375f'][team % 6]!;
  if (p === undefined) {
    return (
      <div
        className="size-9 rounded-full border-[1.5px] border-dashed"
        style={{ borderColor: 'var(--color-border-default)' }}
      />
    );
  }
  const initial = p.username.replace(/^Bot /, '').charAt(0).toUpperCase();
  return (
    <div
      className="flex size-9 items-center justify-center rounded-full text-[12px] font-extrabold text-white shadow-sm"
      style={{ background: teamColor }}
    >
      {p.isBot ? <Bot size={14} /> : initial}
    </div>
  );
}

function EmptySlotPanel() {
  return (
    <div
      className="flex h-[132px] items-center justify-center rounded-[12px] border-[1.5px] border-dashed text-[12px]"
      style={{ borderColor: 'var(--color-border-default)', color: 'var(--color-label-tertiary)' }}
    >
      Slot bekliyor
    </div>
  );
}

function ReadyPanel({
  state, now, countdownStartedAt, timings,
}: {
  state: BattleSerialised['state'];
  now: number;
  countdownStartedAt: number | null;
  timings: typeof TimingsT;
}) {
  if (state === 'countdown' && countdownStartedAt !== null) {
    const remaining = Math.max(0, timings.countdownMs - (now - countdownStartedAt));
    const sec = Math.ceil(remaining / 1000);
    return (
      <div
        className="flex h-[132px] items-center justify-center rounded-[12px] border text-[64px] font-extrabold tabular-nums leading-none"
        style={{
          background: 'var(--color-surface-tertiary)',
          borderColor: 'var(--color-accent)',
          color: 'var(--color-accent)',
        }}
      >
        <span key={sec} style={{ animation: 'cb-total-bump 320ms ease-out' }}>{sec}</span>
      </div>
    );
  }
  return (
    <div
      className="flex h-[132px] items-center justify-center rounded-[12px] border text-[12px] font-semibold"
      style={{
        background: 'var(--color-surface-tertiary)',
        borderColor: 'var(--color-border-default)',
        color: 'var(--color-label-secondary)',
      }}
    >
      Hazır…
    </div>
  );
}

function ActionBtn({ variant, onClick, loading, children }: {
  variant: 'primary' | 'secondary' | 'ghost';
  onClick: () => void;
  loading?: boolean;
  children: React.ReactNode;
}) {
  const base = 'inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-[13px] font-bold transition-colors disabled:opacity-40';
  let style: React.CSSProperties = {};
  if (variant === 'primary') {
    style = { background: 'var(--color-accent)', color: 'var(--color-label-inverted)' };
  } else if (variant === 'secondary') {
    style = {
      background: 'var(--color-surface-tertiary)',
      color: 'var(--color-label-primary)',
      border: '1px solid var(--color-border-default)',
    };
  } else {
    style = { color: 'var(--color-label-secondary)' };
  }
  return (
    <button type="button" onClick={onClick} disabled={loading} className={base} style={style}>
      {loading && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

function ResultOverlay({ battle }: { battle: BattleSerialised }) {
  const winners = battle.winningSlots
    .map((s) => battle.participants.find((p) => p.slot === s))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);

  // Top 3 most valuable pulls across all winning slots — flexed beside the
  // payout number so the eye lands on the actual skins they won.
  const topPulls = useMemo(() => {
    const out: Array<{
      slot: number;
      skinName: string;
      skinImageUrl: string | null;
      skinRarity: string;
      valueCC: bigint;
    }> = [];
    for (const r of battle.rounds) {
      for (const p of r.pulls) {
        if (!battle.winningSlots.includes(p.slot)) continue;
        out.push({
          slot: p.slot,
          skinName: p.skinName,
          skinImageUrl: p.skinImageUrl,
          skinRarity: p.skinRarity,
          valueCC: BigInt(p.valueCC),
        });
      }
    }
    return out.sort((a, b) => (a.valueCC > b.valueCC ? -1 : 1)).slice(0, 6);
  }, [battle.rounds, battle.winningSlots]);

  const isTie = winners.length > 1;

  return (
    <div
      className="relative overflow-hidden rounded-[18px] border"
      style={{
        borderColor: '#facc15',
        boxShadow: '0 0 0 1px #facc15, 0 16px 50px rgba(250,204,21,0.30)',
        animation: 'cb-result-rise 520ms cubic-bezier(0.34,1.56,0.64,1)',
      }}
    >
      {/* AI-generated trophy room — sits behind everything as cinematic backdrop */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/trophy-room.jpg"
        alt=""
        aria-hidden
        className="absolute inset-0 size-full object-cover"
        loading="lazy"
      />
      {/* Warm tint + readability scrim layered on top of the photo */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(120deg, rgba(250,204,21,0.18) 0%, rgba(0,0,0,0.45) 35%, rgba(0,0,0,0.65) 100%)',
        }}
        aria-hidden
      />

      {/* Confetti shower across the whole hero */}
      <ConfettiRain />

      <div className="relative z-10 flex flex-wrap items-center gap-6 p-6">
        {/* Left: trophy + winner names */}
        <div className="flex shrink-0 items-center gap-4">
          <div
            className="flex size-16 items-center justify-center rounded-full"
            style={{
              background: 'linear-gradient(135deg, #facc15, #f59e0b)',
              boxShadow: '0 6px 20px rgba(250,204,21,0.65)',
              animation: 'cb-crown-spin 2.2s ease-in-out infinite',
            }}
          >
            <Trophy size={28} style={{ color: '#fff' }} />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.12em]" style={{ color: '#fde68a' }}>
              {isTie ? 'Beraberlik' : 'Kazanan'}
            </div>
            <div
              className="mt-0.5 leading-none"
              style={{
                color: '#fff',
                fontFamily: 'var(--font-display), sans-serif',
                fontWeight: 700,
                fontSize: 30,
                textShadow: '0 2px 14px rgba(0,0,0,0.55)',
                letterSpacing: '0.01em',
              }}
            >
              {winners.map((w) => w.username).join(' · ') || '—'}
            </div>
          </div>
        </div>

        {/* Middle: payout — the actual dopamine punch */}
        <div className="flex flex-col items-start">
          <div className="text-[10px] font-bold uppercase tracking-[0.10em]" style={{ color: '#fde68a' }}>
            Kazanılan
          </div>
          <div
            className="tabular-nums leading-none"
            style={{
              fontFamily: 'var(--font-display), sans-serif',
              fontWeight: 700,
              fontSize: 56,
              letterSpacing: '0.01em',
              background: 'linear-gradient(135deg, #fde68a 0%, #facc15 30%, #f59e0b 60%, #22c55e 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 4px 18px rgba(250,204,21,0.40))',
            }}
          >
            +{formatUsd(BigInt(battle.perWinnerPayoutCC ?? '0'))}
          </div>
        </div>

        {/* Right: top winning skins — visual proof of the haul */}
        {topPulls.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-1.5">
            {topPulls.map((pp, i) => {
              const rgb = (RARITY_GLOW_RGB as Record<string, string>)[pp.skinRarity] ?? '120,120,120';
              return (
                <div
                  key={`${pp.slot}-${i}`}
                  className="flex w-[88px] shrink-0 flex-col items-center gap-1 rounded-[8px] border p-2"
                  style={{
                    background: `linear-gradient(180deg, rgba(${rgb},0.18), var(--color-surface-tertiary))`,
                    borderColor: `rgba(${rgb},0.45)`,
                    boxShadow: `inset 0 2px 0 0 rgb(${rgb})`,
                  }}
                  title={pp.skinName}
                >
                  {pp.skinImageUrl !== null && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pp.skinImageUrl} alt="" className="h-10 w-full object-contain" />
                  )}
                  <div
                    className="text-[10px] font-extrabold tabular-nums"
                    style={{ color: 'var(--color-label-primary)' }}
                  >
                    {formatUsd(pp.valueCC)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer: PF reveal note */}
      <div
        className="relative z-10 border-t px-6 py-2 text-[10px] font-semibold"
        style={{
          borderColor: 'rgba(250,204,21,0.30)',
          color: 'var(--color-label-tertiary)',
        }}
      >
        Server seed açıklandı · {battle.id}
      </div>
    </div>
  );
}

function modeText(m: BattleSerialised['mode']): string {
  switch (m) {
    case 'classic':  return 'Classic';
    case 'crazy':    return 'Crazy';
    case 'terminal': return 'Terminal';
    case 'group':    return 'Group';
  }
}

/**
 * ConfettiRain — pure CSS confetti raining inside the parent (parent must be
 * `position: relative; overflow: hidden`). Each piece restarts via CSS
 * animation loop, so this is a fire-and-forget element with no JS tick cost.
 * 36 pieces × randomised colour / drift / spin / delay — feels organic.
 */
const CONFETTI_COLOURS = ['#facc15', '#22c55e', '#0a84ff', '#bf5af2', '#ff6b35', '#ff375f', '#30d158'];
const CONFETTI_PIECES = 44;

function ConfettiRain() {
  // Stable per-mount randomisation — useMemo would re-evaluate on every parent
  // re-render via the props, so we compute once with a ref-equivalent pattern.
  const pieces = useMemo(() => {
    const list: Array<{
      left: number; size: number; colour: string; drift: number; spin: number;
      delay: number; duration: number; shape: 'rect' | 'circle';
    }> = [];
    for (let i = 0; i < CONFETTI_PIECES; i++) {
      list.push({
        left: Math.random() * 100,
        size: 6 + Math.random() * 7,
        colour: CONFETTI_COLOURS[Math.floor(Math.random() * CONFETTI_COLOURS.length)]!,
        drift: (Math.random() - 0.5) * 120,
        spin: 360 + Math.random() * 1080,
        // Tek seferlik patlama: tüm parçalar ilk 600ms içinde başlasın
        delay: Math.random() * 0.4,
        duration: 1.4 + Math.random() * 0.8,
        shape: Math.random() > 0.5 ? 'rect' : 'circle',
      });
    }
    return list;
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden rounded-[14px]" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            top: 0,
            left: `${p.left}%`,
            width: p.size,
            height: p.shape === 'rect' ? p.size * 1.6 : p.size,
            background: p.colour,
            borderRadius: p.shape === 'circle' ? '50%' : '2px',
            // Custom props consumed by the cb-confetti-burst keyframe.
            ['--drift' as string]: `${p.drift}px`,
            ['--spin'  as string]: `${p.spin}deg`,
            animation: `cb-confetti-burst ${p.duration}s ease-out ${p.delay}s 1 forwards`,
            opacity: 0,
          }}
        />
      ))}
    </div>
  );
}
