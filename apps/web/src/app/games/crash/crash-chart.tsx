'use client';

import { useEffect, useRef, useState } from 'react';
import { multiplierAt } from '@crazycase/game-crash';

export type ChartPhase = 'betting' | 'running' | 'crashed';

interface Props {
  phase: ChartPhase;
  phaseStartedAt: number;
  bettingDurationMs: number;
  crashedDurationMs: number;
  crashPoint: number | null;
}

/**
 * Crash chart — canvas-rendered, kept dead simple.
 *
 *   Everything derives from one variable: t (seconds since round started).
 *
 *   x(t)  — plane horizontal position. Linear in t, capped at the right edge.
 *   y(t)  — plane vertical position, on the J-curve y = baseY − K·(x−x0)^p.
 *   curve — from (x0, baseY) to (x(t), y(t)), drawn each frame.
 *   plane — at (x(t), y(t)), tilted along local tangent.
 *
 *   On crash: freeze x(t), let plane fall with gravity, dim the curve red.
 *
 * Why canvas, not SVG: SVG's getPointAtLength + stroke-dasharray triggered
 * layout work on every frame and felt laggy. Canvas writes pixels to a
 * single texture each frame, no DOM churn.
 */

const PLANE_RED = '#ef4444';
const PLANE_YELLOW = '#fbbf24';
const PLANE_GLASS = '#fef3c7';
const CURVE_LIVE = '#ef4444';
const CURVE_DEAD = '#dc2626';

const PAD_LEFT = 36;
const PAD_BOTTOM = 40;
const PAD_RIGHT = 80;
const PAD_TOP = 60;

// J-shape exponent. 1.7–2.0 reads nicely; lower = flatter; higher = sharper bend.
const CURVE_P = 1.85;

// Plane horizontal travel: eased over PLANE_FULL_SEC so the start is
// gentle (flat takeoff) and the climb into the J's steep part comes later.
// xRel = dx * min(1, (t / PLANE_FULL_SEC) ^ PLANE_EASE)
const PLANE_FULL_SEC = 9;
const PLANE_EASE = 1.8;

// Plane silhouette is drawn in this local space (units = pixels).
// Largest negative x defines the back of the tail.
const PLANE_W = 64;
const PLANE_H = 36;

export function CrashChart({
  phase,
  phaseStartedAt,
  bettingDurationMs,
  crashedDurationMs: _crashedDurationMs,
  crashPoint,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 400 });

  const phaseRef = useRef(phase);
  const startedAtRef = useRef(phaseStartedAt);
  const bettingMsRef = useRef(bettingDurationMs);
  const crashPointRef = useRef<number | null>(crashPoint);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { startedAtRef.current = phaseStartedAt; }, [phaseStartedAt]);
  useEffect(() => { bettingMsRef.current = bettingDurationMs; }, [bettingDurationMs]);
  useEffect(() => { crashPointRef.current = crashPoint; }, [crashPoint]);

  const multTextRef = useRef<HTMLDivElement | null>(null);
  const statusTextRef = useRef<HTMLDivElement | null>(null);
  const countdownOverlayRef = useRef<HTMLDivElement | null>(null);
  const countdownNumberRef = useRef<HTMLDivElement | null>(null);
  const countdownRingRef = useRef<SVGCircleElement | null>(null);
  const countdownSecRef = useRef<number>(-1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Sync canvas pixel buffer to CSS size + DPR
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.floor(size.w * dpr);
    c.height = Math.floor(size.h * dpr);
    c.style.width = `${size.w}px`;
    c.style.height = `${size.h}px`;
    const ctx = c.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [size.w, size.h]);

  useEffect(() => {
    let raf: number | null = null;
    let cancelled = false;

    // Position at the moment of crash — captured the first crashed frame
    // we render, so the plane has a fixed launchpad for its fall.
    let crashFreeze: { x: number; y: number; bustElapsed: number } | null = null;

    const tick = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const W = size.w;
      const H = size.h;
      if (!canvas || !ctx || W === 0 || H === 0) {
        raf = requestAnimationFrame(tick);
        return;
      }

      const ph = phaseRef.current;
      const startedAt = startedAtRef.current;
      const now = Date.now();

      // Reset transforms (DPR scale applied via setTransform on resize)
      ctx.clearRect(0, 0, W, H);

      // ─── Geometry of the J for THIS frame ───────────────────────────
      // Anchor: bottom-left = (x0, baseY). Tip ceiling at (x0+dx, PAD_TOP).
      const x0 = PAD_LEFT;
      const baseY = H - PAD_BOTTOM;
      const xMax = W - PAD_RIGHT;
      const dx = Math.max(1, xMax - x0);
      const rise = baseY - PAD_TOP;
      // K is the multiplier in y(x) = baseY − K·(x−x0)^p that makes the
      // curve pass through the ceiling at x=xMax.
      const K = rise / Math.pow(dx, CURVE_P);

      const yAt = (xRel: number) => baseY - K * Math.pow(Math.max(0, xRel), CURVE_P);

      // ─── betting ──
      if (ph === 'betting') {
        crashFreeze = null;

        if (multTextRef.current) multTextRef.current.style.opacity = '0';
        if (statusTextRef.current) statusTextRef.current.style.opacity = '0';

        const totalMs = bettingMsRef.current;
        const elapsedMs = Math.max(0, now - startedAt);
        const remainingMs = Math.max(0, totalMs - elapsedMs);
        const ceilSec = Math.max(0, Math.ceil(remainingMs / 1000));

        if (countdownOverlayRef.current) countdownOverlayRef.current.style.opacity = '1';
        if (countdownNumberRef.current && countdownSecRef.current !== ceilSec) {
          countdownSecRef.current = ceilSec;
          countdownNumberRef.current.textContent = String(ceilSec);
          countdownNumberRef.current.style.animation = 'none';
          // eslint-disable-next-line @typescript-eslint/no-unused-expressions
          countdownNumberRef.current.offsetHeight;
          countdownNumberRef.current.style.animation =
            'cc-countdown-pop 520ms cubic-bezier(0.34,1.56,0.64,1)';
        }
        if (countdownRingRef.current) {
          const C = 2 * Math.PI * 86;
          const p = totalMs > 0 ? elapsedMs / totalMs : 1;
          countdownRingRef.current.style.strokeDasharray = String(C);
          countdownRingRef.current.style.strokeDashoffset = String(C * p);
        }
        raf = requestAnimationFrame(tick);
        return;
      }

      if (countdownOverlayRef.current) countdownOverlayRef.current.style.opacity = '0';
      countdownSecRef.current = -1;
      if (multTextRef.current) multTextRef.current.style.opacity = '1';
      if (statusTextRef.current) statusTextRef.current.style.opacity = '1';

      // ─── Compute the plane's tip ────────────────────────────────────
      // running: tip travels with elapsedSec
      // crashed: tip frozen at bust moment, plane falls below it
      let tipX: number;
      let tipY: number;
      // bobOffset = how far the tip is displaced from the pure-J y at tipX.
      // Used to bend the tail of the curve smoothly toward the tip.
      let bobOffset = 0;
      // hoverBlend = 0 while climbing the J, 1 once fully pinned at the top.
      // Drives both bob amplitude AND plane tilt levelling (steep → flat).
      let hoverBlend = 0;

      // Eased horizontal progress along the J: 0 at t=0, 1 at PLANE_FULL_SEC+
      const xRelFor = (t: number) => {
        const p = Math.min(1, Math.max(0, t / PLANE_FULL_SEC));
        return dx * Math.pow(p, PLANE_EASE);
      };

      if (ph === 'crashed') {
        const m = crashPointRef.current ?? 1;
        const bustElapsed = solveElapsedForMultiplier(m);
        if (!crashFreeze) {
          const xRel = xRelFor(bustElapsed);
          crashFreeze = {
            x: x0 + xRel,
            y: yAt(xRel),
            bustElapsed,
          };
        }
        tipX = crashFreeze.x;
        tipY = crashFreeze.y;
      } else {
        const elapsedSec = Math.max(0, (now - startedAt) / 1000);
        const xRel = xRelFor(elapsedSec);
        tipX = x0 + xRel;
        tipY = yAt(xRel);

        // Whole-graph bob: the entire J (plane + curve) drifts up and down
        // together. Active from the start with a small amplitude; once the
        // plane reaches the top, amplitude grows so the "floating in place"
        // feeling reads clearly. Same bobOffset is added to every curve
        // sample below, so the curve and the plane move as one rigid piece.
        const HOVER_HZ = 0.25;
        const AMP_CLIMB = 10; // px while climbing the J
        const AMP_HOVER = 28; // px once pinned at the top
        const pinnedT = Math.max(0, elapsedSec - PLANE_FULL_SEC);
        hoverBlend = Math.min(1, pinnedT / 1.2); // 0 mid-climb → 1 fully hovering
        const amp = AMP_CLIMB + (AMP_HOVER - AMP_CLIMB) * hoverBlend;
        bobOffset = Math.sin(elapsedSec * Math.PI * 2 * HOVER_HZ) * amp;
        tipY += bobOffset;
      }

      // ─── Draw the J curve from origin to tip ────────────────────────
      // Only the LAST chunk of the curve breathes with the plane. The
      // start stays glued to the origin and the body of the J is steady;
      // bob fades in via smoothstep so the bend is invisible mid-curve
      // and reaches full at the tip. This matches Aviator's behaviour:
      // the dangling tail of the curve floats with the plane while the
      // base of the J never moves.
      const tipXRel = tipX - x0;
      const N = 40;
      const BEND_FRAC = 0.35; // last 35% of the curve carries the bob
      const yBent = (xr: number) => {
        const baseYAt = yAt(xr);
        if (bobOffset === 0 || tipXRel <= 0) return baseYAt;
        const t = xr / tipXRel; // 0..1
        if (t <= 1 - BEND_FRAC) return baseYAt;
        const u = (t - (1 - BEND_FRAC)) / BEND_FRAC; // 0..1 across the bend
        const ease = u * u * (3 - 2 * u); // smoothstep
        return baseYAt + bobOffset * ease;
      };

      ctx.beginPath();
      ctx.moveTo(x0, baseY);
      for (let i = 1; i <= N; i++) {
        const xr = (tipXRel * i) / N;
        ctx.lineTo(x0 + xr, yBent(xr));
      }
      // Stroke the curve
      const strokeColor = ph === 'crashed' ? CURVE_DEAD : CURVE_LIVE;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 5;
      ctx.shadowColor = 'rgba(239,68,68,0.55)';
      ctx.shadowBlur = ph === 'crashed' ? 6 : 14;
      ctx.globalAlpha = ph === 'crashed' ? 0.55 : 1;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;

      // Fill area below the curve down to baseY
      ctx.beginPath();
      ctx.moveTo(x0, baseY);
      for (let i = 1; i <= N; i++) {
        const xr = (tipXRel * i) / N;
        ctx.lineTo(x0 + xr, yBent(xr));
      }
      ctx.lineTo(tipX, baseY);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, PAD_TOP, 0, baseY);
      grad.addColorStop(0, 'rgba(239,68,68,0.32)');
      grad.addColorStop(1, 'rgba(239,68,68,0.02)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = ph === 'crashed' ? 0.35 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;

      // ─── Plane ──────────────────────────────────────────────────────
      let planeX = tipX;
      let planeY = tipY;
      let planeRotDeg: number;

      const animPhase = now / 1000; // shared seconds-based phase for animations

      if (ph === 'crashed') {
        const tCrash = Math.max(0, (now - startedAt) / 1000);
        const G = 2400; // px/s²
        planeX = tipX + tCrash * 50;
        planeY = tipY + 0.5 * G * tCrash * tCrash;
        // Nose down up to 90° as the plane dives.
        planeRotDeg = Math.min(90, tCrash * 240);
        if (planeY < H + 60) {
          drawPlane(ctx, planeX, planeY, planeRotDeg, animPhase, true);
        }
      } else {
        // Tangent slope at tipXRel: dy/dx = -K·p·(x-x0)^(p-1)
        const slope = -K * CURVE_P * Math.pow(Math.max(0.001, tipXRel), CURVE_P - 1);
        const tangentDeg = (Math.atan(slope) * 180) / Math.PI;
        const climbDeg = Math.max(-55, Math.min(0, tangentDeg));
        // Once the plane reaches the top, level out: climbDeg → 0°.
        // hoverBlend goes 0 (climbing) → 1 (fully hovering at the top).
        planeRotDeg = climbDeg * (1 - hoverBlend);
        drawPlane(ctx, planeX, planeY, planeRotDeg, animPhase, false);
      }

      // ─── Multiplier text + status ──────────────────────────────────
      if (ph === 'crashed') {
        const m = crashPointRef.current ?? 1;
        if (multTextRef.current) {
          multTextRef.current.style.color = PLANE_RED;
          multTextRef.current.style.textShadow =
            '0 4px 22px rgba(239,68,68,0.55), 0 0 30px rgba(239,68,68,0.30)';
          multTextRef.current.innerHTML =
            `${m.toFixed(2)}<span style="color:${PLANE_RED};font-size:0.65em;margin-left:4px;opacity:0.7;">×</span>`;
        }
        if (statusTextRef.current) {
          statusTextRef.current.textContent = 'PATLADI';
          statusTextRef.current.style.color = PLANE_RED;
        }
      } else {
        const elapsedSec = Math.max(0, (now - startedAt) / 1000);
        const currentM = multiplierAt(elapsedSec);
        if (multTextRef.current) {
          multTextRef.current.style.color = '#fff';
          multTextRef.current.style.textShadow =
            '0 4px 22px rgba(0,0,0,0.55), 0 0 38px rgba(239,68,68,0.30)';
          multTextRef.current.innerHTML =
            `${currentM.toFixed(2)}<span style="color:rgba(255,255,255,0.45);font-size:0.65em;margin-left:4px;">×</span>`;
        }
        if (statusTextRef.current) {
          statusTextRef.current.textContent = 'UÇUYOR';
          statusTextRef.current.style.color = PLANE_YELLOW;
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [size.w, size.h]);

  return (
    <div
      ref={containerRef}
      className="relative size-full overflow-hidden rounded-[18px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/scenes/crash-cockpit.jpg"
        alt=""
        aria-hidden
        className="absolute inset-0 size-full object-cover opacity-25"
        loading="lazy"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, color-mix(in srgb, var(--color-surface-primary) 75%, transparent) 0%, transparent 30%, transparent 65%, color-mix(in srgb, var(--color-surface-primary) 80%, transparent) 100%)',
        }}
        aria-hidden
      />

      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" />

      <div className="pointer-events-none relative z-10 flex h-full flex-col items-center justify-center text-center">
        <div
          ref={multTextRef}
          className="tabular-nums leading-none transition-opacity duration-300"
          style={{
            fontFamily: 'var(--font-display), sans-serif',
            fontSize: 'clamp(72px, 14vw, 180px)',
            fontWeight: 700,
            letterSpacing: '0.01em',
            color: '#fff',
            textShadow: '0 4px 22px rgba(0,0,0,0.55), 0 0 38px rgba(239,68,68,0.30)',
          }}
        >
          1.00<span style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.65em', marginLeft: 4 }}>×</span>
        </div>
        <div
          ref={statusTextRef}
          className="mt-4 text-[12px] font-extrabold uppercase transition-opacity duration-300"
          style={{ letterSpacing: '0.32em', color: PLANE_YELLOW, textShadow: '0 2px 8px rgba(0,0,0,0.55)' }}
        >
          UÇUYOR
        </div>
      </div>

      <div
        ref={countdownOverlayRef}
        className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center transition-opacity duration-300"
        style={{
          opacity: 0,
          background:
            'radial-gradient(ellipse 50% 50% at 50% 50%, color-mix(in srgb, #fbbf24 18%, transparent), transparent 65%)',
        }}
        aria-live="polite"
      >
        <div className="relative">
          <svg width={200} height={200} viewBox="0 0 200 200" className="block">
            <circle cx={100} cy={100} r={86} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth={6} />
            <circle
              ref={countdownRingRef}
              cx={100} cy={100} r={86}
              fill="none"
              stroke="#fbbf24"
              strokeWidth={6}
              strokeLinecap="round"
              transform="rotate(-90 100 100)"
              style={{
                filter: 'drop-shadow(0 0 14px rgba(251,191,36,0.55))',
                transition: 'stroke-dashoffset 100ms linear',
              }}
            />
          </svg>
          <div
            ref={countdownNumberRef}
            className="absolute inset-0 flex items-center justify-center tabular-nums"
            style={{
              fontFamily: 'var(--font-display), sans-serif',
              fontWeight: 700,
              fontSize: 112,
              lineHeight: 1,
              color: '#fff',
              textShadow: '0 4px 22px rgba(0,0,0,0.65), 0 0 32px rgba(251,191,36,0.45)',
            }}
          >
            10
          </div>
        </div>
        <div
          className="mt-5 text-[13px] font-extrabold uppercase"
          style={{
            letterSpacing: '0.32em',
            color: PLANE_YELLOW,
            textShadow: '0 2px 8px rgba(0,0,0,0.55)',
          }}
        >
          Bahisler Açık
        </div>
      </div>

      <style jsx>{`
        @keyframes cc-countdown-pop {
          0%   { transform: scale(1); }
          25%  { transform: scale(1.18); }
          60%  { transform: scale(0.96); }
          100% { transform: scale(1); }
        }
      `}</style>
    </div>
  );
}

/* ─── helpers ────────────────────────────────────────────────────────── */

/**
 * Vintage propeller-plane silhouette with three animated bits:
 *   1) Propeller disc spinning blur (rotating + radial streaks)
 *   2) Engine exhaust puff at the rear, flickering opacity
 *   3) Wingtip navigation lights blinking (one red, one yellow, alternating)
 *
 * Geometry: nose at origin, tail to the left, top biplane wing above, lower
 * monoplane wing below. ~70px long, ~46px tall.
 *
 *   isCrashed = true draws the same plane but skips engine smoke and dims
 *   the navigation lights — looks like a damaged bird falling out of the sky.
 */
function drawPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotDeg: number,
  animPhase: number,
  isCrashed: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);

  // ─── Tiny exhaust trail (thin streak behind the tail) ─────────────
  // Drawn first so the plane body covers its near end. Fades out with a
  // gradient over ~40px; very faint and slim — just a hint of motion.
  {
    const trailLen = 42;
    const tailX = -64;
    const trailGrad = ctx.createLinearGradient(tailX, 0, tailX - trailLen, 0);
    trailGrad.addColorStop(0, 'rgba(255,235,180,0.55)');
    trailGrad.addColorStop(0.6, 'rgba(255,150,90,0.18)');
    trailGrad.addColorStop(1, 'rgba(255,90,50,0)');
    ctx.fillStyle = trailGrad;
    ctx.beginPath();
    // Very thin elongated ellipse — peak thickness 1.6px
    ctx.ellipse(tailX - trailLen / 2, 0, trailLen / 2, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ─── Engine exhaust puff (drawn behind the body) ───────────────────
  if (!isCrashed) {
    const flicker = 0.45 + Math.sin(animPhase * 18) * 0.18 + Math.cos(animPhase * 11) * 0.12;
    ctx.save();
    ctx.globalAlpha = Math.max(0.2, Math.min(0.85, flicker));
    const exhaustGrad = ctx.createRadialGradient(-58, 0, 0, -58, 0, 14);
    exhaustGrad.addColorStop(0, 'rgba(255,200,80,0.95)');
    exhaustGrad.addColorStop(0.5, 'rgba(255,90,40,0.65)');
    exhaustGrad.addColorStop(1, 'rgba(255,40,20,0)');
    ctx.fillStyle = exhaustGrad;
    ctx.beginPath();
    ctx.ellipse(-58, 0, 14 + Math.sin(animPhase * 16) * 2, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ─── Body (fuselage) with gradient shading ─────────────────────────
  const bodyGrad = ctx.createLinearGradient(0, -8, 0, 8);
  bodyGrad.addColorStop(0, '#fb7185'); // light top
  bodyGrad.addColorStop(0.5, PLANE_RED);
  bodyGrad.addColorStop(1, '#991b1b'); // dark bottom
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.bezierCurveTo(2, -7, -10, -9, -28, -8);
  ctx.bezierCurveTo(-44, -7, -52, -5, -56, -3);
  ctx.lineTo(-58, 0);
  ctx.lineTo(-56, 3);
  ctx.bezierCurveTo(-52, 5, -44, 7, -28, 8);
  ctx.bezierCurveTo(-10, 9, 2, 7, 6, 0);
  ctx.closePath();
  ctx.fill();

  // Body highlight stripe
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.bezierCurveTo(-14, -3.5, -36, -3.5, -52, -1.5);
  ctx.stroke();

  // ─── Top biplane wing ──────────────────────────────────────────────
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-8, -6);
  ctx.lineTo(-2, -26);
  ctx.lineTo(-36, -23);
  ctx.lineTo(-30, -8);
  ctx.closePath();
  ctx.fill();
  // wing struts
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-10, -8); ctx.lineTo(-7, -24);
  ctx.moveTo(-26, -8); ctx.lineTo(-30, -22);
  ctx.stroke();
  // wing top edge highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-3, -25); ctx.lineTo(-34, -22);
  ctx.stroke();

  // ─── Lower wing ───────────────────────────────────────────────────
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-10, 4);
  ctx.lineTo(-4, 18);
  ctx.lineTo(-32, 16);
  ctx.lineTo(-30, 7);
  ctx.closePath();
  ctx.fill();

  // ─── Tail fin (vertical) ──────────────────────────────────────────
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(-48, -4);
  ctx.lineTo(-54, -20);
  ctx.lineTo(-62, -2);
  ctx.lineTo(-54, 0);
  ctx.closePath();
  ctx.fill();

  // ─── Tail horizontal stabiliser ───────────────────────────────────
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-50, -1);
  ctx.lineTo(-66, -4);
  ctx.lineTo(-66, 4);
  ctx.lineTo(-50, 1);
  ctx.closePath();
  ctx.fill();

  // ─── Cockpit canopy (curved glass dome) ───────────────────────────
  const glassGrad = ctx.createLinearGradient(-20, -8, -20, -2);
  glassGrad.addColorStop(0, '#fffbeb');
  glassGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.moveTo(-10, -5);
  ctx.bezierCurveTo(-12, -10, -22, -10, -26, -5);
  ctx.lineTo(-10, -5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // canopy reflection
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-13, -7.5);
  ctx.bezierCurveTo(-16, -9, -20, -9, -23, -7.5);
  ctx.stroke();

  // ─── Wheels (landing gear stub) ───────────────────────────────────
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(-16, 13, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-26, 13, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-16, 10); ctx.lineTo(-14, 5);
  ctx.moveTo(-26, 10); ctx.lineTo(-26, 5);
  ctx.stroke();

  // ─── Navigation lights — alternating blink ───────────────────────
  const blink = (Math.sin(animPhase * 6) + 1) * 0.5; // 0..1
  const navAlpha = isCrashed ? 0.2 : 1;
  // Left wingtip (red)
  ctx.save();
  ctx.globalAlpha = navAlpha * (0.4 + blink * 0.6);
  ctx.fillStyle = '#ef4444';
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(-36, -23, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Right wingtip (yellow, anti-phase)
  ctx.save();
  ctx.globalAlpha = navAlpha * (0.4 + (1 - blink) * 0.6);
  ctx.fillStyle = PLANE_YELLOW;
  ctx.shadowColor = PLANE_YELLOW;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(-2, -26, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ─── Propeller — always spinning, fast. ──────────────────────────
  // 35 rad/s ≈ 5.5 rev/s, fast enough to look like a real propeller blur.
  // Wrapped mod 2π for float-precision safety on long sessions.
  const spin = (animPhase * 35) % (Math.PI * 2);
  ctx.save();
  ctx.translate(8, 0);
  // Soft motion-blur disc behind the blades — very transparent so blades read.
  ctx.globalAlpha = 0.12;
  const discGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, 13);
  discGrad.addColorStop(0, 'rgba(255,243,199,0.9)');
  discGrad.addColorStop(1, 'rgba(255,243,199,0)');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Blades — drawn longer and thicker so spin is visible.
  ctx.rotate(spin);
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(0, 13);
  ctx.stroke();
  // Second blade perpendicular
  ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = '#fde68a';
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(0, 11);
  ctx.stroke();
  // Hub on top
  ctx.rotate(-Math.PI / 2 - spin); // reset rotation for hub
  ctx.fillStyle = PLANE_YELLOW;
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(-0.4, -0.4, 0.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

// Suppress unused var lint for plane dimensions (documentation only)
void PLANE_W;
void PLANE_H;

/**
 * Invert multiplierAt(t)=m by binary search. Used only when entering the
 * crashed phase to freeze the plane at the right spot on the J.
 */
function solveElapsedForMultiplier(m: number): number {
  if (m <= 1) return 0;
  let lo = 0;
  let hi = 60;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (multiplierAt(mid) < m) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
