'use client';

import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import {
  PLINKO_MULTIPLIERS, plinkoTier,
  type PlinkoRisk, type PlinkoRows, type PlinkoStep,
} from '@crazycase/game-plinko';
import { sfxPeg } from './plinko-audio';

export interface ActiveBall {
  id: number;
  path: PlinkoStep[];
  bucketIndex: number;
  multiplier: number;
  betCC: bigint;
  payoutCC: bigint;
  startedAt: number;
}

export interface PlinkoBoardHandle {
  flashBucket: (bucketIndex: number, deltaText?: string, deltaColor?: string) => void;
}

interface FloatDelta {
  bucketIndex: number;
  text: string;
  color: string;
  startedAt: number;
}

interface Props {
  rows: PlinkoRows;
  risk: PlinkoRisk;
  activeBalls: ActiveBall[];
  onBallLanded: (ball: ActiveBall) => void;
}

const TIER_COLOR: Record<ReturnType<typeof plinkoTier>, string> = {
  red: '#dc2626',
  orange: '#ea580c',
  yellow: '#f5b300',
  green: '#16a34a',
  blue: '#2861ff',
};
const TIER_FG: Record<ReturnType<typeof plinkoTier>, string> = {
  red: '#fff',
  orange: '#fff',
  yellow: '#3a1f00',
  green: '#fff',
  blue: '#fff',
};

const PEG_HIT_MS = 180; // her peg arasındaki düşüş süresi (akıcı + fizik hissi için)
const BALL_RADIUS = 6.5;
const PEG_RADIUS = 3.2;
// Bucket'a girdikten sonra mini z-bounce süresi (ms). Sonra landed.
const BOUNCE_MS = 220;

export const PlinkoBoard = forwardRef<PlinkoBoardHandle, Props>(function PlinkoBoard(
  { rows, risk, activeBalls, onBallLanded },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeBallsRef = useRef(activeBalls);
  const onLandedRef = useRef(onBallLanded);
  const rowsRef = useRef(rows);
  const riskRef = useRef(risk);

  // Bucket vurgu state'leri — birden fazla bucket aynı anda flash'lanabilir.
  const bucketFlashRef = useRef<Map<number, number>>(new Map());
  const floatsRef = useRef<FloatDelta[]>([]);

  useImperativeHandle(ref, () => ({
    flashBucket(bucketIndex: number, deltaText?: string, deltaColor?: string) {
      bucketFlashRef.current.set(bucketIndex, performance.now());
      if (deltaText !== undefined) {
        floatsRef.current.push({
          bucketIndex,
          text: deltaText,
          color: deltaColor ?? '#22a06b',
          startedAt: performance.now(),
        });
      }
    },
  }), []);

  useEffect(() => {
    activeBallsRef.current = activeBalls;
    onLandedRef.current = onBallLanded;
    rowsRef.current = rows;
    riskRef.current = risk;
  });

  useEffect(() => {
    const cv = canvasRef.current;
    const container = containerRef.current;
    if (cv === null || container === null) return;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;

    const DPR = window.devicePixelRatio || 1;
    function resize() {
      if (cv === null || container === null || ctx === null) return;
      const rect = container.getBoundingClientRect();
      cv.width = rect.width * DPR;
      cv.height = rect.height * DPR;
      cv.style.width = `${rect.width}px`;
      cv.style.height = `${rect.height}px`;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Her top için en son tetiklenen peg index'ini izle (ses için)
    const lastPegByBall = new Map<number, number>();
    const landedByBall = new Set<number>();
    // Trail: ball.id → son 6 pozisyon (head = en yeni).
    const trailByBall = new Map<number, Array<{ x: number; y: number }>>();
    const TRAIL_LEN = 6;
    let rafId: number | null = null;

    function render() {
      if (ctx === null || cv === null || container === null) return;
      const rect = container.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      const curRows = rowsRef.current;
      const curRisk = riskRef.current;
      const nowPerf = performance.now();

      ctx.clearRect(0, 0, W, H);

      // === Geometri ===
      // Peg grid: triangular Galton board.
      // Row r (0..curRows-1) has (r+1) pegs centered.
      // Bottom: curRows+1 buckets.
      const padTop = 28;
      const padBottom = 56; // bucket alanı
      const padSide = 16;
      const boardH = H - padTop - padBottom;
      const rowGap = boardH / (curRows + 1);
      // Peg yatay aralığı: en alt sırada (curRows pegs+1) bucket var → bucket genişliği
      const usableW = W - padSide * 2;
      const colGap = usableW / (curRows + 1);
      const cxBoard = W / 2;

      function pegPos(row: number, col: number): { x: number; y: number } {
        const y = padTop + (row + 0.5) * rowGap + (rowGap * 0.5);
        const x = cxBoard + (col - row / 2) * colGap;
        return { x, y };
      }

      function bucketCenter(idx: number): { x: number; y: number } {
        const y = H - padBottom + 22;
        const x = cxBoard + (idx - curRows / 2) * colGap;
        return { x, y };
      }

      // === PEGS ===
      for (let r = 0; r < curRows; r++) {
        for (let c = 0; c <= r; c++) {
          const { x, y } = pegPos(r, c);
          ctx.beginPath();
          ctx.arc(x, y, PEG_RADIUS, 0, Math.PI * 2);
          const g = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, PEG_RADIUS);
          g.addColorStop(0, '#3a3f4a');
          g.addColorStop(1, '#0a0d14');
          ctx.fillStyle = g;
          ctx.fill();
        }
      }

      // === BUCKETS ===
      const multTable = PLINKO_MULTIPLIERS[curRows][curRisk];
      const bucketH = 32;
      const bucketGap = 2;
      const bucketW = colGap - bucketGap;
      const bucketY = H - padBottom + 4;

      for (let i = 0; i <= curRows; i++) {
        const mult = multTable[i] as number;
        const tier = plinkoTier(mult);
        const bg = TIER_COLOR[tier];
        const fg = TIER_FG[tier];
        const { x: bx } = bucketCenter(i);
        const rectX = bx - bucketW / 2;

        // Flash + jump: top değince kova ~120ms yukarı sıçrar + ışıldar
        let flashGlow = 0;
        let jumpOffset = 0;
        let scale = 1;
        const flashStart = bucketFlashRef.current.get(i);
        if (flashStart !== undefined) {
          const elapsed = nowPerf - flashStart;
          const FLASH_DUR = 520;
          if (elapsed >= FLASH_DUR) {
            bucketFlashRef.current.delete(i);
          } else {
            const t = elapsed / FLASH_DUR;
            flashGlow = 1 - t;
            // Sıçrama: ilk %30'da hızla yukarı, sonra yumuşak iniş
            if (t < 0.3) {
              const u = t / 0.3;
              jumpOffset = -u * 12;
            } else {
              const u = (t - 0.3) / 0.7;
              jumpOffset = -12 * (1 - u * u);
            }
            // Scale pop
            scale = 1 + 0.08 * (1 - t);
          }
        }

        ctx.save();
        ctx.translate(bx, bucketY + bucketH / 2 + jumpOffset);
        ctx.scale(scale, scale);
        ctx.translate(-bx, -(bucketY + bucketH / 2));

        if (flashGlow > 0) {
          ctx.shadowColor = bg;
          ctx.shadowBlur = 24 * flashGlow;
        }
        roundRect(ctx, rectX, bucketY, bucketW, bucketH, 6);
        const grad = ctx.createLinearGradient(0, bucketY, 0, bucketY + bucketH);
        const baseTop = flashGlow > 0 ? lighten(bg, 0.20) : lighten(bg, 0.12);
        const baseBot = flashGlow > 0 ? lighten(bg, 0.05) : shade(bg, -0.12);
        grad.addColorStop(0, baseTop);
        grad.addColorStop(1, baseBot);
        ctx.fillStyle = grad;
        ctx.fill();

        // Highlight ring during flash
        if (flashGlow > 0) {
          ctx.strokeStyle = `rgba(255,255,255,${0.55 * flashGlow})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 ${curRows >= 16 ? 9 : 11}px Sora, system-ui, sans-serif`;
        ctx.fillText(`${formatMult(mult)}×`, bx, bucketY + bucketH / 2);
        ctx.restore();
      }

      // === FLOAT DELTAS ===
      const FLOAT_DUR = 1200;
      const remaining: FloatDelta[] = [];
      for (const fd of floatsRef.current) {
        const elapsed = nowPerf - fd.startedAt;
        if (elapsed >= FLOAT_DUR) continue;
        remaining.push(fd);
        const t = elapsed / FLOAT_DUR;
        const { x: bx } = bucketCenter(fd.bucketIndex);
        // Yukarı doğru süzül, sonda fade
        const liftY = bucketY - 6 - t * 48;
        const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
        const scl = 1 + t * 0.15;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(bx, liftY);
        ctx.scale(scl, scl);
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 6;
        ctx.fillStyle = fd.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 16px Sora, system-ui, sans-serif';
        ctx.fillText(fd.text, 0, 0);
        ctx.restore();
      }
      floatsRef.current = remaining;

      // === BALLS ===
      const balls = activeBallsRef.current;
      const activeIds = new Set<number>();
      for (const ball of balls) {
        activeIds.add(ball.id);
        if (landedByBall.has(ball.id)) continue;
        const elapsed = nowPerf - ball.startedAt;
        const totalSteps = ball.path.length;
        const stepF = elapsed / PEG_HIT_MS;

        // Hedef bucket merkezi (son adım + bounce için ortak)
        const bc = bucketCenter(ball.bucketIndex);
        const targetY = bucketY - BALL_RADIUS;

        // Bounce: peg-to-peg adımları (totalSteps) bittikten sonra BOUNCE_MS sürer.
        const peggingEndMs = totalSteps * PEG_HIT_MS;
        const bouncePhase = elapsed - peggingEndMs;
        if (bouncePhase >= BOUNCE_MS) {
          // Bounce bitti → landed
          landedByBall.add(ball.id);
          lastPegByBall.delete(ball.id);
          trailByBall.delete(ball.id);
          onLandedRef.current(ball);
          continue;
        }

        let x: number;
        let y: number;

        if (stepF < 0) {
          // Henüz başlamadı (clock sync)
          const top = pegPos(0, 0);
          x = top.x;
          y = top.y - 24;
        } else if (stepF < totalSteps) {
          // Peg-to-peg interpolasyonu: stepIdx → stepIdx+1.
          // Son adımda (stepIdx === totalSteps - 1) hedef peg yerine bucket.
          const stepIdx = Math.floor(stepF);
          const f = stepF - stepIdx;

          let prevCol = 0;
          for (let i = 0; i < stepIdx; i++) {
            if (ball.path[i] === 'R') prevCol++;
          }
          const fromPeg = pegPos(stepIdx, prevCol);

          let toX: number;
          let toY: number;
          const isLast = stepIdx === totalSteps - 1;
          if (isLast) {
            // Son peg → bucket
            toX = bc.x;
            toY = targetY;
          } else {
            let nextCol = prevCol;
            if (ball.path[stepIdx] === 'R') nextCol++;
            const nextPeg = pegPos(stepIdx + 1, nextCol);
            toX = nextPeg.x;
            toY = nextPeg.y;
          }

          // Yatay: smoothstep
          const easeX = f * f * (3 - 2 * f);
          x = fromPeg.x + (toX - fromPeg.x) * easeX;

          // Dikey: yerçekimi t² profili. Son adımda peg-bounce lift uygulamayız
          // çünkü top bucket'a giriyor — bounce'ı bucket bounce'ı yapacak.
          const easeY = f * f * (1.5 - 0.5 * f);
          const bounceLift = isLast ? 0 : Math.sin(f * Math.PI) * 5 * (1 - f * 0.6);
          y = fromPeg.y + (toY - fromPeg.y) * easeY - bounceLift;

          // Peg vuruş sesi (her step başında bir kez)
          if (f < 0.04) {
            const lastPeg = lastPegByBall.get(ball.id) ?? -1;
            if (lastPeg !== stepIdx) {
              lastPegByBall.set(ball.id, stepIdx);
              sfxPeg(stepIdx / totalSteps);
            }
          }
        } else {
          // Bucket bounce: top targetY'ye varmış, küçük sönen sıçrama.
          const bp = Math.max(0, Math.min(1, bouncePhase / BOUNCE_MS));
          x = bc.x;
          // Sönen sinüs: pik 7px, ikinci yarıda azalan
          const lift = Math.sin(bp * Math.PI) * 7 * (1 - bp * 0.6);
          y = targetY - lift;
        }

        // Trail update
        let trail = trailByBall.get(ball.id);
        if (!trail) {
          trail = [];
          trailByBall.set(ball.id, trail);
        }
        trail.unshift({ x, y });
        if (trail.length > TRAIL_LEN) trail.length = TRAIL_LEN;

        // Trail çiz (eski → yeni, opacity artar)
        for (let i = trail.length - 1; i >= 1; i--) {
          const p = trail[i]!;
          const alpha = 0.10 * (1 - i / TRAIL_LEN);
          const r = BALL_RADIUS * (1 - i * 0.08);
          ctx.save();
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(245, 179, 0, ${alpha})`;
          ctx.fill();
          ctx.restore();
        }

        // Top çiz
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
        const ballGrad = ctx.createRadialGradient(x - 2, y - 2, 0.5, x, y, BALL_RADIUS);
        ballGrad.addColorStop(0, '#ffe680');
        ballGrad.addColorStop(0.6, '#f5b300');
        ballGrad.addColorStop(1, '#a16e00');
        ctx.fillStyle = ballGrad;
        ctx.shadowColor = 'rgba(245, 179, 0, 0.55)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.restore();
      }

      // Düşmüş veya artık aktif olmayan trail'leri temizle
      for (const id of trailByBall.keys()) {
        if (!activeIds.has(id) || landedByBall.has(id)) trailByBall.delete(id);
      }

      rafId = requestAnimationFrame(render);
    }
    render();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-[18px] border"
      style={{
        background:
          'radial-gradient(ellipse 60% 50% at 50% 0%, rgba(52,211,153,0.10) 0%, transparent 65%),' +
          'linear-gradient(180deg, #131822 0%, #0c0f15 100%)',
        borderColor: 'rgba(52,211,153,0.14)',
        minHeight: 680,
        boxShadow:
          'inset 0 1px 0 rgba(255,255,255,0.04), 0 30px 70px -40px rgba(0,0,0,0.9)',
      }}
    >
      {/* Top-edge accent bar — emerald drop indicator */}
      <div
        className="absolute left-4 right-4 top-0 z-10 h-[2px]"
        style={{
          background: 'linear-gradient(90deg, transparent, #34d399, transparent)',
          boxShadow: '0 0 12px rgba(52,211,153,0.55)',
        }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
    </div>
  );
});

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function shade(hex: string, amount: number): string {
  const m = hex.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
  if (!m) return hex;
  let r = parseInt(m[1]!, 16);
  let g = parseInt(m[2]!, 16);
  let b = parseInt(m[3]!, 16);
  r = Math.max(0, Math.min(255, Math.round(r + 255 * amount)));
  g = Math.max(0, Math.min(255, Math.round(g + 255 * amount)));
  b = Math.max(0, Math.min(255, Math.round(b + 255 * amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function lighten(hex: string, amount: number): string { return shade(hex, amount); }

function formatMult(m: number): string {
  if (m >= 100) return m.toFixed(0);
  if (m >= 10) return m.toFixed(0);
  if (m >= 1) return m.toFixed(1);
  return m.toFixed(2).replace(/\.00$/, '').replace(/0$/, '');
}
