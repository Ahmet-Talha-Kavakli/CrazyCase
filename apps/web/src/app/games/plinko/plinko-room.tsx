'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PLINKO_DEFAULT_RISK, PLINKO_DEFAULT_ROWS,
  type PlinkoRisk, type PlinkoRows,
} from '@crazycase/game-plinko';
import { useWallet } from '@/lib/store';
import { formatUsd, parseUsd } from '@/lib/format';
import { crashWin, crashLoss, crashWarn } from '../crash/crash-toast';
import { CrashFX, type CrashFXHandle } from '../crash/crash-fx';
import { PlinkoBoard, type ActiveBall, type PlinkoBoardHandle } from './plinko-board';
import { BetPanel } from './bet-panel';
import type { HistoryItem } from './history-strip';
import { sfxDrop, sfxLand, getMuted, setMuted, unlockAudio } from './plinko-audio';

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
  path: ('L' | 'R')[];
  bucketIndex: number;
  multiplier: number;
}

const MULTI_DROP_STAGGER_MS = 110; // çoklu drop'larda topların aralığı

function parsePositiveBigInt(s: string): bigint | null {
  return parseUsd(s);
}

function formatMult(m: number): string {
  if (m >= 10) return m.toFixed(0);
  if (m >= 1) return m.toFixed(1);
  return m.toFixed(2).replace(/0$/, '');
}

export function PlinkoRoom() {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const recordHistory = useWallet((s) => s.recordHistory);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [betInput, setBetInput] = useState('1.00');
  const [rows, setRows] = useState<PlinkoRows>(PLINKO_DEFAULT_ROWS);
  const [risk, setRisk] = useState<PlinkoRisk>(PLINKO_DEFAULT_RISK);
  const [dropCount, setDropCount] = useState<number>(1);
  const [activeBalls, setActiveBalls] = useState<ActiveBall[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [muted, setMutedState] = useState(true);

  const ballIdRef = useRef(1);
  const fxRef = useRef<CrashFXHandle | null>(null);
  const boardRef = useRef<PlinkoBoardHandle | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { initialiseIfNeeded(); setMutedState(getMuted()); }, [initialiseIfNeeded]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/games/plinko/session/init', { method: 'POST' });
        if (!res.ok) throw new Error('session init failed');
        const data = (await res.json()) as { sessionId: string; serverSeedHash: string };
        if (cancelled) return;
        setSessionId(data.sessionId);
      } catch {
        // sessizce başarısız
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /** Top kovaya değdiğinde — settlement burada. */
  const handleBallLanded = useCallback((ball: ActiveBall) => {
    setActiveBalls((prev) => prev.filter((b) => b.id !== ball.id));

    const net = ball.payoutCC - ball.betCC;
    sfxLand(ball.multiplier);

    let deltaText: string;
    let deltaColor: string;
    if (net > 0n) {
      deltaText = `+${formatUsd(net)}`;
      deltaColor = '#22a06b';
    } else if (ball.payoutCC > 0n) {
      // Stake'in altı ama 0 değil — turuncu
      deltaText = `−${formatUsd(ball.betCC - ball.payoutCC)}`;
      deltaColor = '#ea580c';
    } else {
      deltaText = `−${formatUsd(ball.betCC)}`;
      deltaColor = '#dc2626';
    }
    boardRef.current?.flashBucket(ball.bucketIndex, deltaText, deltaColor);

    if (ball.payoutCC > 0n) credit(ball.payoutCC);
    setHistory((h) => [{ id: ball.id, multiplier: ball.multiplier }, ...h].slice(0, 30));

    if (ball.multiplier >= 1) {
      fxRef.current?.flashWin();
      if (ball.multiplier >= 10) {
        fxRef.current?.shakeScreen(ball.multiplier >= 100 ? 'hard' : 'soft');
        const wrap = wrapperRef.current;
        if (wrap !== null) {
          const rect = wrap.getBoundingClientRect();
          fxRef.current?.fireConfetti({
            x: rect.width * 0.5, y: rect.height * 0.6,
            intensity: Math.min(3, 0.8 + ball.multiplier * 0.02),
          });
        }
      }
    } else if (ball.multiplier < 0.5) {
      fxRef.current?.flashCrash();
    }

    // Sadece büyük kazançlarda toast (her drop'ta toast spam'lemek istemiyoruz —
    // float delta zaten görsel feedback veriyor)
    if (net >= 1000n) {
      crashWin(`${formatMult(ball.multiplier)}× · +${formatUsd(net)}`, { duration: 2500 });
    }
  }, [credit]);

  /** Tek bir top için API çağrısı + ball spawn. Settlement onLanded'da. */
  const dropOne = useCallback(async (bet: bigint, startDelay: number) => {
    try {
      const res = await fetch('/api/games/plinko/round/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, betCC: bet.toString(), rows, risk }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Drop reddedildi (${res.status})`);
      }
      const data = (await res.json()) as PlayResponse;

      const id = ballIdRef.current++;
      const payoutCC = BigInt(data.payoutCC);
      const ball: ActiveBall = {
        id,
        path: data.path,
        bucketIndex: data.bucketIndex,
        multiplier: data.multiplier,
        betCC: bet,
        payoutCC,
        startedAt: performance.now() + startDelay,
      };
      setActiveBalls((prev) => [...prev, ball]);

      recordHistory({
        roundId: `plinko-${data.roundId}`,
        gameType: 'plinko',
        caseName: 'Plinko',
        wonSkinName: `${data.multiplier}× · ${data.rows} sıra · ${data.risk}`,
        wonSkinRarity: payoutCC > bet ? 'covert' : payoutCC > 0n ? 'classified' : 'milspec',
        wonSkinPriceCC: data.payoutCC,
        costCC: bet.toString(),
        serverSeedHash: data.serverSeedHash,
        clientSeed: data.clientSeed,
        nonce: data.nonce,
        rngRaw: data.rngRaw,
        endedAt: Date.now(),
      });
    } catch (err) {
      credit(bet);
      crashLoss(err instanceof Error ? err.message : 'Drop başarısız');
    }
  }, [sessionId, rows, risk, credit, recordHistory]);

  const placeDrop = useCallback(async () => {
    if (sessionId === null) { crashWarn('Oturum açılıyor, biraz bekle'); return; }
    const bet = parsePositiveBigInt(betInput) ?? 0n;
    if (bet < 10n) { crashWarn('Minimum $0.10'); return; }
    const totalCost = bet * BigInt(dropCount);
    if (totalCost > BigInt(balanceCC)) { crashLoss('Bakiye yetersiz'); return; }

    for (let i = 0; i < dropCount; i++) {
      const ok = debit(bet);
      if (!ok) { crashLoss('Bakiyeden düşülemedi'); return; }
      sfxDrop();
      // startDelay = 0 — gerçek stagger aşağıdaki await ile sağlanır.
      // Eskiden iki yerde stagger uygulanıyordu (startDelay + await), bu yüzden
      // multi-ball'larda toplar "duraklamış gibi" görünüyordu.
      void dropOne(bet, 0);
      if (i < dropCount - 1) {
        await new Promise((resolve) => setTimeout(resolve, MULTI_DROP_STAGGER_MS));
      }
    }
  }, [sessionId, betInput, balanceCC, debit, dropCount, dropOne]);

  const onMutedToggle = useCallback((v: boolean) => {
    setMutedState(v); setMuted(v); if (!v) unlockAudio();
  }, []);

  const bet = parsePositiveBigInt(betInput) ?? 0n;
  const totalCost = bet * BigInt(dropCount);
  const dropDisabled = sessionId === null || bet < 10n || totalCost > BigInt(balanceCC);
  const configLocked = activeBalls.length > 0;

  return (
    <div className="-mx-[max(1rem,calc((100vw-1280px)/2))] flex flex-col gap-3 p-[8px_24px_28px] min-h-[calc(100vh-180px)]">
      <header className="flex items-center justify-between px-1">
        <h1
          style={{
            fontFamily: 'var(--font-display), system-ui, sans-serif',
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: '0.01em',
            lineHeight: 1,
            color: '#fff',
            textShadow: '0 2px 14px rgba(52,211,153,0.22)',
            margin: 0,
          }}
        >
          PLINKO
        </h1>
      </header>
      <div className="grid grid-cols-[1fr_320px] gap-[14px]">
      <div ref={wrapperRef} className="relative flex min-w-0 flex-col gap-[14px]">
        <PlinkoBoard
          ref={boardRef}
          rows={rows}
          risk={risk}
          activeBalls={activeBalls}
          onBallLanded={handleBallLanded}
        />
        <CrashFX containerRef={wrapperRef} handleRef={fxRef} />
      </div>

      <BetPanel
        balance={BigInt(balanceCC)}
        betInput={betInput}
        onBetInputChange={setBetInput}
        rows={rows}
        onRowsChange={setRows}
        risk={risk}
        onRiskChange={setRisk}
        dropCount={dropCount}
        onDropCountChange={setDropCount}
        totalCost={totalCost}
        onDrop={placeDrop}
        dropDisabled={dropDisabled}
        configLocked={configLocked}
        history={history}
        muted={muted}
        onMutedToggle={onMutedToggle}
      />
      </div>
    </div>
  );
}
