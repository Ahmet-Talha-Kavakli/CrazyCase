'use client';

import { useEffect, useRef } from 'react';
import { WHEEL_ORDER, type RouletteColor } from '@crazycase/game-roulette';
import { sfxSpinStart, sfxSpinTick, sfxSpinLand } from '@/lib/roulette-audio';

// =====================================================================
// SVG ikonlar (canvas-uyumlu inline string) — color-icons.tsx'te DOM
// versiyonu var; burada aynı path'ler ama tek string + Image() yüklemesi için.
// =====================================================================
const ICON_SVG: Record<RouletteColor, string> = {
  red: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48"><path d="M12 2.5l2.62 6.04 6.56.55-4.98 4.29 1.5 6.43L12 16.5l-5.7 3.31 1.5-6.43L2.82 9.09l6.56-.55L12 2.5z" fill="white"/><path d="M12 6.5l1.4 3.2 3.5.3-2.65 2.28.8 3.42L12 13.95l-3.05 1.75.8-3.42L7.1 10l3.5-.3L12 6.5z" fill="rgba(255,255,255,0.25)"/></svg>`,
  green: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48"><rect x="3.5" y="8" width="17" height="12" rx="1.5" fill="white"/><rect x="3.5" y="6.5" width="17" height="3" rx="1" fill="white" opacity="0.85"/><path d="M9 6V4.5C9 3.67 9.67 3 10.5 3h3c.83 0 1.5.67 1.5 1.5V6" stroke="white" stroke-width="1.5" stroke-linecap="round" fill="none"/><rect x="10.5" y="11.5" width="3" height="4" rx="0.5" fill="rgba(0,0,0,0.35)"/><circle cx="12" cy="13" r="0.7" fill="white"/></svg>`,
  black: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="48" height="48"><path d="M6.5 11.5c0-3.5 1.5-6 4-7 .5-.2 1 .1 1.1.6l.6 4c.1.7.7 1.2 1.4 1.2h.5c.6 0 1.1.4 1.3 1l1.5 4.5c.6 1.8-.7 3.7-2.6 3.7H9.5c-1.65 0-3-1.35-3-3v-5z" fill="white"/><rect x="9" y="2.8" width="1.4" height="6" rx="0.7" fill="white"/><rect x="11" y="2" width="1.4" height="7" rx="0.7" fill="white"/><rect x="13" y="2.5" width="1.4" height="6.5" rx="0.7" fill="white"/><rect x="6" y="16.5" width="9" height="3" rx="1" fill="white" opacity="0.6"/></svg>`,
};

// Module-level icon cache — sayfa boyunca tek yükleme
const iconImageCache: Partial<Record<RouletteColor, HTMLImageElement>> = {};
function loadIcons(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') { resolve(); return; }
    const colors: RouletteColor[] = ['red', 'green', 'black'];
    let pending = colors.length;
    if (pending === 0) { resolve(); return; }
    for (const c of colors) {
      if (iconImageCache[c]) { pending--; if (pending === 0) resolve(); continue; }
      const img = new Image();
      img.onload = () => { iconImageCache[c] = img; pending--; if (pending === 0) resolve(); };
      img.onerror = () => { pending--; if (pending === 0) resolve(); };
      img.src = `data:image/svg+xml;utf8,${encodeURIComponent(ICON_SVG[c])}`;
    }
  });
}

export type WheelPhase = 'betting' | 'spinning' | 'resolved';

interface Props {
  phase: WheelPhase;
  /** Server'ın açıkladığı kazanan slot (spinning + resolved'da). */
  winningSlot: number | null;
  /** Spinning fazının server-side başlangıç ms — animasyon clock'u. */
  phaseStartedAt: number;
  /** Spinning fazı süresi (ms). */
  spinningDurationMs: number;
  /** Betting fazı kalan ms (countdown için, room'dan gelir). */
  bettingDurationMs: number;
  /** Phase görsel olarak betting iken kalan saniye, room'dan. */
  resolvedDurationMs: number;
  /** Tooltip / debug için ping (ms). */
  ping?: number;
  /** Component'in vurgulayacağı renk — kullanıcının seçili bahsi varsa, vs. */
  highlightColor?: RouletteColor | null;
}

// =====================================================================
// Geometri
// =====================================================================
const SLOT_W = 96;          // her slotun pixel genişliği
const SLOT_GAP = 4;          // slotlar arası gap
const SLOT_STEP = SLOT_W + SLOT_GAP;
const VISIBLE_SLOTS = 9;     // ekranda görünür yaklaşık slot sayısı (kenar fade'leri için lazım değil — width'ten hesaplanır)
const WHEEL_REPEATS = 60;    // sonsuz şerit hissi için kaç kez tekrarlanacak
const POINTER_OFFSET_X = 0;  // pointer yatay konumu plot center'a göre

// Renk paletleri — tokens'tan import etmek yerine hard-code, oyun-spesifik
const COLOR_BG: Record<RouletteColor, string> = {
  red: '#dc2626',
  black: '#1f2937',
  green: '#10b981',
};
const COLOR_BG_HI: Record<RouletteColor, string> = {
  red: '#ef4444',
  black: '#374151',
  green: '#22c55e',
};

/**
 * Yatay roulette şeridi.
 *
 * Mimari:
 *   - Tek bir Canvas, kendi rAF loop'u
 *   - Faz değişimini ref'lerden okur (parent her snap'ta re-render etse de loop kesilmez)
 *   - betting'de hafif sağa-sola idle salınımı
 *   - spinning'de:
 *       - Phase başında deterministik bir hedef X koordinatı seçilir:
 *           target = (WHEEL_REPEATS/2) * WHEEL_SIZE * SLOT_STEP + winningSlot * SLOT_STEP + jitter
 *       - rAF her frame'inde ease-out cubic ile current pozisyon hedefe yaklaşır
 *       - Pointer altından geçen her slotta sfxSpinTick çalınır
 *       - Animasyon bittiğinde sfxSpinLand çağrılır
 *   - resolved'da winningSlot üstüne pointer kilitli kalır + glow
 */

export function RouletteWheel({
  phase,
  winningSlot,
  phaseStartedAt,
  spinningDurationMs,
  bettingDurationMs,
  resolvedDurationMs,
  ping,
  highlightColor,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const countdownLabelRef = useRef<HTMLSpanElement | null>(null);
  const subLabelRef = useRef<HTMLSpanElement | null>(null);

  // Refs — parent re-render olsa da rAF içinden taze değer okuyabilelim
  const phaseRef = useRef(phase);
  const winningSlotRef = useRef(winningSlot);
  const phaseStartedAtRef = useRef(phaseStartedAt);
  const spinningMsRef = useRef(spinningDurationMs);
  const bettingMsRef = useRef(bettingDurationMs);
  const resolvedMsRef = useRef(resolvedDurationMs);
  const highlightColorRef = useRef(highlightColor);

  useEffect(() => {
    phaseRef.current = phase;
    winningSlotRef.current = winningSlot;
    phaseStartedAtRef.current = phaseStartedAt;
    spinningMsRef.current = spinningDurationMs;
    bettingMsRef.current = bettingDurationMs;
    resolvedMsRef.current = resolvedDurationMs;
    highlightColorRef.current = highlightColor;
  });

  useEffect(() => {
    const cv = canvasRef.current;
    const container = containerRef.current;
    if (cv === null || container === null) return;
    const ctx = cv.getContext('2d');
    if (ctx === null) return;

    // İkon resimlerini preload et (canvas drawImage için)
    void loadIcons();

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

    // ============================================================
    // Animasyon state — tek effect mount'unda yaşar
    // ============================================================
    let scrollX = 0;          // şu anki yatay scroll (pixel)
    let lastSlotUnderPointer = -1;
    let lastSeenPhase: WheelPhase | null = null;
    let lastSeenStartedAt: number | null = null;

    // Spinning parametreleri — phase girişinde set edilir
    let spinStartScroll = 0;
    let spinTargetScroll = 0;
    let spinStartedAtPerf = 0;
    let landAnnounced = false;
    /** Kümülatif slot sayacı — her spin'de bu kadar daha "ileriye" gidiyor.
     *  scrollX zaten negatif yöne kayıyor, yeni spin için mevcut scrollX'ten
     *  bağımsız olarak HER ROUND'DA yeniden 80-120 slot mesafe ekleyecek şekilde
     *  hedef seçiyoruz. Böylece round değişimleri arasında spin mesafesi sabit kalır.
     */

    function initSpin() {
      const winSlot = winningSlotRef.current ?? 0;
      const rect = container!.getBoundingClientRect();
      const pointerX = rect.width / 2 + POINTER_OFFSET_X;

      // Şu anda pointer'ın altındaki "slot indeks" konumu (slotIndex-space'te float):
      // pointerX = scrollX + slotIndex * SLOT_STEP + SLOT_W/2
      // → currentSlotIndexFloat = (pointerX - scrollX - SLOT_W/2) / SLOT_STEP
      const currentSlotIdxFloat = (pointerX - scrollX - SLOT_W / 2) / SLOT_STEP;
      // Yuvarla — şu anki tam slot
      const currentSlotIdx = Math.round(currentSlotIdxFloat);
      // Şu anki konumun "wheel içinde" hangi color slot'una denk geldiği
      const totalSlotsInRepeat = WHEEL_ORDER.length;
      const currentWheelMod = ((currentSlotIdx % totalSlotsInRepeat) + totalSlotsInRepeat) % totalSlotsInRepeat;

      // Hedef wheel slot'una ulaşmak için gereken delta (winSlot ile current arasındaki fark)
      // Pozitif yönde gidiyoruz (slotIdx artıyor = wheel sola kayıyor = scrollX negatife)
      let deltaToWinSlot = winSlot - currentWheelMod;
      if (deltaToWinSlot <= 0) deltaToWinSlot += totalSlotsInRepeat;

      // Bu round'da kaç tam tur atalım: ~9.5s için 8-10 tam tur, sonu yavaş yavaş yaklaşıyor hissi
      const fullCycles = 8 + Math.floor(Math.random() * 3); // 8, 9 veya 10
      const totalSlotsToTravel = fullCycles * totalSlotsInRepeat + deltaToWinSlot;

      const targetSlotIdx = currentSlotIdx + totalSlotsToTravel;
      // Hafif jitter (slot içinde ±%15) ki landing pixel-perfect aynı yerde olmasın
      // ama her zaman slot'un içinde — pointer slot ortasına yakın dursun
      const jitter = (Math.random() - 0.5) * (SLOT_W * 0.3);
      spinStartScroll = scrollX;
      spinTargetScroll = pointerX - targetSlotIdx * SLOT_STEP - SLOT_W / 2 + jitter;
      spinStartedAtPerf = performance.now();
      landAnnounced = false;
    }

    /**
     * Spin easing — CS gambling sitelerinin (CSGORoll, Rollbit) klasik profili.
     *
     * İlk yarısında hızlı koşuyor, son %40'lık kısımda iyice yavaşlıyor.
     * easeOutExpo benzeri ama biraz daha yumuşak: pow(4) + son %5'te bir
     * "stretch" — pointer son slotun üstüne yapışacakmış gibi dursun.
     *
     * t = 0    →  0
     * t = 0.30 →  0.76
     * t = 0.55 →  0.96
     * t = 0.80 →  0.998
     * t = 1    →  1
     */
    function spinEase(t: number): number {
      return 1 - Math.pow(1 - t, 4);
    }

    let rafId: number | null = null;

    function render() {
      if (ctx === null || cv === null || container === null) return;
      const rect = container.getBoundingClientRect();
      const W = rect.width;
      const H = rect.height;
      ctx.clearRect(0, 0, W, H);

      const curPhase = phaseRef.current;
      const curPhaseStartedAt = phaseStartedAtRef.current;
      const perfNow = performance.now();

      // === Faz değişimi ===
      // Yeni round başladıysa (phaseStartedAt değişti) initSpin çağırırız bile
      // önceki phase aynıydıysa (snap'ı kaçırmış olabiliriz)
      const phaseOrStartChanged = lastSeenPhase !== curPhase || lastSeenStartedAt !== curPhaseStartedAt;
      if (phaseOrStartChanged) {
        if (curPhase === 'spinning') {
          // Server'a göre spinning'in başlangıç zamanı = curPhaseStartedAt (server's Date.now())
          // Şu an client time = Date.now(). Aradaki fark kadar offset uygula.
          const serverElapsedMs = Date.now() - curPhaseStartedAt;
          // Çok geç kaldıysak (snap geç ulaştı veya wheel mount yeni) spin'i sıkıştır:
          // perfNow'dan geriye doğru bir başlangıç hesapla.
          initSpin();
          // Offset: spinStartedAtPerf'i serverElapsedMs kadar geri al
          spinStartedAtPerf = perfNow - Math.max(0, serverElapsedMs);
          // Sadece "yeni" giriş ise spin start sound çal (snap geç gelmediyse)
          if (serverElapsedMs < 600 && lastSeenPhase !== 'spinning') {
            sfxSpinStart();
          }
        } else if (curPhase === 'resolved') {
          // Wheel hala spinning'de bitmediyse, "land" sesini çal ve scrollX'i targete oturt
          if (lastSeenPhase === 'spinning' && !landAnnounced) {
            scrollX = spinTargetScroll;
            sfxSpinLand();
            landAnnounced = true;
          }
        }
        lastSeenPhase = curPhase;
        lastSeenStartedAt = curPhaseStartedAt;
      }

      // === scrollX güncelle ===
      if (curPhase === 'spinning') {
        const t = Math.min(1, (perfNow - spinStartedAtPerf) / spinningMsRef.current);
        const eased = spinEase(t);
        const prev = scrollX;
        scrollX = spinStartScroll + (spinTargetScroll - spinStartScroll) * eased;

        // Tick: pointer altından geçen yeni slot var mı?
        const pointerX = W / 2 + POINTER_OFFSET_X;
        const slotIdxUnderPointer = Math.floor((pointerX - scrollX - SLOT_W / 2) / SLOT_STEP);
        if (slotIdxUnderPointer !== lastSlotUnderPointer && Math.abs(prev - scrollX) > 0) {
          lastSlotUnderPointer = slotIdxUnderPointer;
          // velocity = 1 - eased (animasyon ilerledikçe yavaşlar)
          sfxSpinTick(Math.max(0, 1 - eased));
        }

        // Animasyon bitti mi?
        if (t >= 1 && !landAnnounced) {
          landAnnounced = true;
          sfxSpinLand();
        }
      } else if (curPhase === 'betting') {
        // Hafif idle drift — sola doğru yavaşça akar, "canlı" hissi
        scrollX -= 0.4;
      } else if (curPhase === 'resolved') {
        // Pozisyonu sabit tut (spin sonu pozisyonu)
      }

      // === ÇİZ: arka plan track ===
      ctx.fillStyle = 'var(--track-bg)';
      // Canvas CSS variable kullanamaz — fallback
      ctx.fillStyle = '#0e1116';
      // ... aslında container background'ı CSS'te. Bu yüzden bu satırı sil.
      // Track'ı transparan bırakırız.
      ctx.clearRect(0, 0, W, H);

      // === Yatay rehber çizgi (dikey olarak tam ortada) ===
      const trackH = Math.min(H * 0.55, 130);
      const trackY = (H - trackH) / 2;

      // === Slot'ları çiz ===
      // Görünür range'i hesapla
      const firstVisibleSlotIdx = Math.floor((-scrollX) / SLOT_STEP) - 2;
      const lastVisibleSlotIdx = Math.ceil((W - scrollX) / SLOT_STEP) + 2;

      for (let i = firstVisibleSlotIdx; i <= lastVisibleSlotIdx; i++) {
        const wheelIdx = ((i % WHEEL_ORDER.length) + WHEEL_ORDER.length) % WHEEL_ORDER.length;
        const color = WHEEL_ORDER[wheelIdx]!;
        const x = scrollX + i * SLOT_STEP;
        const isHighlight = highlightColorRef.current === color;
        drawSlot(ctx, x, trackY, SLOT_W, trackH, color, isHighlight, wheelIdx);
      }

      // === Edge fade overlay (sol/sağ) ===
      const fadeGrad = ctx.createLinearGradient(0, 0, W, 0);
      fadeGrad.addColorStop(0, 'rgba(238, 240, 243, 1)');
      fadeGrad.addColorStop(0.08, 'rgba(238, 240, 243, 0)');
      fadeGrad.addColorStop(0.92, 'rgba(238, 240, 243, 0)');
      fadeGrad.addColorStop(1, 'rgba(238, 240, 243, 1)');
      ctx.fillStyle = fadeGrad;
      ctx.fillRect(0, trackY, W, trackH);

      // === Pointer (orta) ===
      const pointerX = W / 2 + POINTER_OFFSET_X;
      drawPointer(ctx, pointerX, trackY, trackH);

      rafId = requestAnimationFrame(render);
    }

    render();

    // === Countdown label (sadece betting fazında görünür) ===
    const labelTimer = setInterval(() => {
      const cd = countdownLabelRef.current;
      const sub = subLabelRef.current;
      if (cd === null || sub === null) return;
      const cur = phaseRef.current;
      const startedAt = phaseStartedAtRef.current;
      const now = Date.now();
      if (cur === 'betting') {
        const remaining = Math.max(0, bettingMsRef.current - (now - startedAt));
        const sec = Math.max(0, Math.ceil(remaining / 1000));
        cd.textContent = `${sec}`;
        sub.textContent = 'sn';
      } else {
        cd.textContent = '';
        sub.textContent = '';
      }
    }, 80);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      clearInterval(labelTimer);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-[14px] border"
      style={{
        background: 'var(--color-surface-primary)',
        borderColor: 'var(--color-border-default)',
        minHeight: 220,
      }}
    >
      {/* Üst kenar accent şerit */}
      <div
        className="absolute left-4 right-4 top-0 z-10 h-[2px]"
        style={{ background: 'var(--color-accent)' }}
      />

      <canvas ref={canvasRef} className="absolute inset-0 size-full" />

      {/* Floating countdown — sadece betting fazında görünür */}
      {phase === 'betting' && (
        <div
          className="absolute left-6 top-[18px] z-10 flex items-baseline gap-1.5 rounded-[12px] border bg-(--color-surface-primary) px-5 py-3"
          style={{
            borderColor: 'var(--color-border-default)',
            borderLeftWidth: 3,
            borderLeftColor: 'var(--color-accent)',
            boxShadow: '0 6px 20px rgba(20,25,35,0.08)',
          }}
        >
          <span
            ref={countdownLabelRef}
            className="font-extrabold leading-none tabular-nums"
            style={{
              fontSize: 40,
              letterSpacing: '-0.02em',
              color: 'var(--color-label-primary)',
            }}
          >
            —
          </span>
          <span
            ref={subLabelRef}
            className="text-[14px] font-semibold"
            style={{ color: 'var(--color-accent)' }}
          >
            sn
          </span>
        </div>
      )}

      {ping !== undefined && (
        <div
          className="absolute bottom-[14px] right-4 z-10 flex items-center gap-[5px] text-[10px] tabular-nums"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          <span
            className="inline-block size-[5px] rounded-full"
            style={{ background: ping < 200 ? 'var(--color-win)' : ping < 500 ? 'var(--color-warning)' : 'var(--color-loss)' }}
          />
          {ping} ms
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Drawing helpers
// =====================================================================

function drawSlot(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  color: RouletteColor,
  highlight: boolean,
  slotNumber: number,
): void {
  // Rounded rect
  const r = 8;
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

  // Gradient bg
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  const bg = highlight ? COLOR_BG_HI[color] : COLOR_BG[color];
  grad.addColorStop(0, bg);
  grad.addColorStop(1, shade(bg, -0.15));
  ctx.fillStyle = grad;
  ctx.fill();

  // Highlight stroke
  if (highlight) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // İç parlama (üst kenar)
  const innerGrad = ctx.createLinearGradient(0, y, 0, y + h * 0.4);
  innerGrad.addColorStop(0, 'rgba(255,255,255,0.18)');
  innerGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // Slot içeriği: her renge kendi ikonu (Covert star / Case / Glove)
  const icon = iconImageCache[color];
  if (icon !== undefined) {
    const iconSize = Math.min(w * 0.55, h * 0.55);
    const iconX = x + (w - iconSize) / 2;
    const iconY = y + (h - iconSize) / 2;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(icon, iconX, iconY, iconSize, iconSize);
    ctx.restore();
  }
  void slotNumber;
}

function drawPointer(ctx: CanvasRenderingContext2D, x: number, trackY: number, trackH: number): void {
  // Üst pointer (üçgen)
  ctx.fillStyle = 'var(--color-accent)';
  ctx.fillStyle = '#22a06b';
  ctx.beginPath();
  ctx.moveTo(x, trackY - 4);
  ctx.lineTo(x - 8, trackY - 18);
  ctx.lineTo(x + 8, trackY - 18);
  ctx.closePath();
  ctx.fill();

  // Alt pointer
  ctx.beginPath();
  ctx.moveTo(x, trackY + trackH + 4);
  ctx.lineTo(x - 8, trackY + trackH + 18);
  ctx.lineTo(x + 8, trackY + trackH + 18);
  ctx.closePath();
  ctx.fill();

  // İnce dikey çizgi
  ctx.strokeStyle = 'rgba(34,160,107,0.55)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x, trackY);
  ctx.lineTo(x, trackY + trackH);
  ctx.stroke();
  ctx.setLineDash([]);
}

function shade(hex: string, amount: number): string {
  // -0.15 → koyulaştır %15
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
