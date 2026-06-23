'use client';

import { useEffect, useRef } from 'react';

/**
 * CrashFX — bütün dopamin overlay'leri tek canvas + DOM ile yönetir.
 *
 * API: bir ref ile erişilir, parent state'ten bağımsız tetiklenir.
 *   fxRef.current?.fireConfetti({ x, y, intensity })
 *   fxRef.current?.flashWin()
 *   fxRef.current?.flashCrash()
 *   fxRef.current?.floatDelta({ text, x, y, color })
 *   fxRef.current?.milestonePing({ x, y, color })
 */

export interface CrashFXHandle {
  fireConfetti(opts?: { x?: number; y?: number; intensity?: number; colors?: string[] }): void;
  flashWin(): void;
  flashCrash(): void;
  shakeScreen(intensity?: 'soft' | 'hard'): void;
  floatDelta(opts: { text: string; x: number; y: number; color?: string }): void;
  milestonePing(opts: { x: number; y: number; color?: string }): void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  rot: number;
  vRot: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'rect' | 'circle';
}

interface Props {
  containerRef: React.RefObject<HTMLDivElement | null>;
  handleRef: React.RefObject<CrashFXHandle | null>;
}

const DEFAULT_COLORS = ['#22a06b', '#2dba7c', '#f59e0b', '#f97316', '#ec4899', '#8b5cf6', '#06b6d4'];

export function CrashFX({ containerRef, handleRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (canvas === null || container === null) return;
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;

    const DPR = window.devicePixelRatio || 1;
    function resize() {
      if (canvas === null || container === null || ctx === null) return;
      const rect = container.getBoundingClientRect();
      canvas.width = rect.width * DPR;
      canvas.height = rect.height * DPR;
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    function loop() {
      if (ctx === null || canvas === null || container === null) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }
      const rect = container.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);
      const ps = particlesRef.current;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]!;
        p.life -= 1 / 60;
        if (p.life <= 0) {
          ps.splice(i, 1);
          continue;
        }
        p.vy += p.gravity;
        p.vx *= 0.995;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;

        const alpha = Math.min(1, p.life / 0.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, (p.size * 2) / 3);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      rafRef.current = requestAnimationFrame(loop);
    }
    rafRef.current = requestAnimationFrame(loop);

    const handle: CrashFXHandle = {
      fireConfetti({ x, y, intensity = 1, colors = DEFAULT_COLORS } = {}) {
        const rect = container.getBoundingClientRect();
        const cx = x ?? rect.width * 0.5;
        const cy = y ?? rect.height * 0.45;
        const count = Math.floor(80 * intensity);
        for (let i = 0; i < count; i++) {
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
          const speed = 5 + Math.random() * 10;
          particlesRef.current.push({
            x: cx + (Math.random() - 0.5) * 20,
            y: cy + (Math.random() - 0.5) * 12,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            gravity: 0.18 + Math.random() * 0.08,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.4,
            size: 5 + Math.random() * 5,
            color: colors[Math.floor(Math.random() * colors.length)]!,
            life: 1.6 + Math.random() * 0.8,
            maxLife: 2.4,
            shape: Math.random() < 0.6 ? 'rect' : 'circle',
          });
        }
      },
      flashWin() {
        const o = overlayRef.current;
        if (o === null) return;
        o.style.background = 'radial-gradient(ellipse at center, rgba(34,160,107,0.45), rgba(34,160,107,0) 70%)';
        o.style.animation = 'none';
        // force reflow
        void o.offsetWidth;
        o.style.animation = 'crash-flash 600ms ease-out';
      },
      flashCrash() {
        const o = overlayRef.current;
        if (o === null) return;
        o.style.background = 'radial-gradient(ellipse at center, rgba(220,38,38,0.55), rgba(220,38,38,0) 75%)';
        o.style.animation = 'none';
        void o.offsetWidth;
        o.style.animation = 'crash-flash 700ms ease-out';
      },
      shakeScreen(intensity = 'soft') {
        const c = container;
        c.style.animation = 'none';
        void c.offsetWidth;
        c.style.animation = intensity === 'hard'
          ? 'crash-shake 420ms cubic-bezier(.36,.07,.19,.97)'
          : 'crash-shake-soft 260ms ease-out';
      },
      floatDelta({ text, x, y, color = '#22a06b' }) {
        const overlay = overlayRef.current;
        if (overlay === null) return;
        const el = document.createElement('div');
        el.textContent = text;
        el.style.cssText = `
          position: absolute;
          left: ${x}px;
          top: ${y}px;
          transform: translate(-50%, -50%);
          color: ${color};
          font-family: var(--font-sans, Sora, sans-serif);
          font-weight: 800;
          font-size: 26px;
          font-variant-numeric: tabular-nums;
          letter-spacing: -0.02em;
          text-shadow: 0 2px 8px ${color}66;
          pointer-events: none;
          animation: crash-delta-float 1400ms cubic-bezier(.2,.7,.3,1) forwards;
          z-index: 30;
        `;
        overlay.appendChild(el);
        setTimeout(() => el.remove(), 1500);
      },
      milestonePing({ x, y, color = '#2dba7c' }) {
        const overlay = overlayRef.current;
        if (overlay === null) return;
        const el = document.createElement('div');
        el.style.cssText = `
          position: absolute;
          left: ${x}px;
          top: ${y}px;
          width: 60px;
          height: 60px;
          margin-left: -30px;
          margin-top: -30px;
          border: 2px solid ${color};
          border-radius: 9999px;
          pointer-events: none;
          animation: crash-milestone-ping 700ms ease-out forwards;
          z-index: 29;
        `;
        overlay.appendChild(el);
        setTimeout(() => el.remove(), 750);
      },
    };
    handleRef.current = handle;

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      handleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 z-20"
      />
      <div
        ref={overlayRef}
        className="pointer-events-none absolute inset-0 z-10"
        style={{ opacity: 0 }}
      />
    </>
  );
}
