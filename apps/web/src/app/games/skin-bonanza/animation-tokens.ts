/**
 * Skin Bonanza — animation tokens.
 *
 * Tüm timing, easing, stagger değerleri burada. Her micro-interaction'ın ms
 * cinsinden süresi + cubic-bezier eğrisi tek yerde. Tune etmek için sadece
 * bu dosyayı değiştir.
 *
 * Turbo mode aktifken DURATIONS.* uniform 0.5x scale'lenir (TURBO_SCALE).
 * Celebration tier'ları turbo'dan ETKİLENMEZ — büyük kazançlar her zaman
 * tadını çıkarmalı.
 */

export const TURBO_SCALE = 0.5;

/** Cubic-bezier easing curves. */
export const EASING = {
  /** Overshoot / back-out — semboller hedefini geçip geri zıplar. */
  dropBackOut: [0.34, 1.56, 0.64, 1] as [number, number, number, number],
  /** Hızlı başla, hızlı bit — sembol patlama. */
  popStrong:   [0.6,  0,    0.8,  0.2] as [number, number, number, number],
  /** Hızlı çık, yavaş bit — counter sayım, fade-out. */
  easeOut:     [0,    0,    0.2,  1] as [number, number, number, number],
  /** Material standard. Button press, micro-interactions. */
  material:    [0.4,  0,    0.2,  1] as [number, number, number, number],
  /** Accelerate — grid clear before re-spin. */
  accelerate:  [0.55, 0.05, 0.85, 0.3] as [number, number, number, number],
} as const;

/** Framer Motion spring presets. */
export const SPRING = {
  /** Symbol drop. */
  drop:  { type: 'spring', stiffness: 280, damping: 14, mass: 0.8 } as const,
  /** Modal / FS entry. */
  modal: { type: 'spring', stiffness: 200, damping: 18 } as const,
  /** Soft idle pulse. */
  idle:  { type: 'spring', stiffness: 120, damping: 18 } as const,
} as const;

/** Core durations in ms. */
export const DURATIONS = {
  // ─── Initial grid drop ────────────────────────────────────────
  /** Single symbol fall to its slot. */
  symbolDrop:           440,
  /** Delay between columns (left→right). */
  columnStagger:         80,
  /** Delay between rows within a column. */
  rowStagger:            55,
  /** Landing squash (scaleY 1→0.92→1). */
  landingSquash:        160,

  // ─── Pre-spin clear ────────────────────────────────────────────
  /** Old symbols fly down before fresh drop. */
  gridClear:            380,
  /** Empty grid pause before new symbols. */
  gridEmptyPause:       120,

  // ─── Win highlight ─────────────────────────────────────────────
  /** Full pulse cycle (scale 1→1.15→1). */
  winHighlight:         700,
  /** Halo glow fade in/out. */
  winHaloGlow:          720,
  /** Delay between highlight end and pop start. */
  winToPopDelay:        160,

  // ─── Symbol pop ────────────────────────────────────────────────
  /** Scale-out + opacity-out. */
  symbolPop:            380,
  /** Stagger between sequential pops in same cluster. */
  popStagger:            55,
  /** Particle lifetime. */
  particleLife:         780,

  // ─── Cascade ───────────────────────────────────────────────────
  /** New symbol fall during cascade (slightly faster than initial). */
  cascadeDrop:          370,
  /** Column stagger during cascade. */
  cascadeColumnStagger:  55,

  // ─── Multiplier crate ──────────────────────────────────────────
  /** Y-axis rotation cycle (idle). */
  multIdleRotate:      3500,
  /** Pulse cycle. */
  multIdlePulse:       1200,
  /** Landing extra glow burst. */
  multLandGlow:         400,
  /** Activation sequential highlight per crate. */
  multActivateEach:     180,
  /** Stagger between crate highlights. */
  multActivateStagger:  130,
  /** "TOTAL MULTIPLIER ×N" counter sayım. */
  multTotalCount:       800,

  // ─── Free spins entry ──────────────────────────────────────────
  /** Pre-trigger tumble freeze. */
  fsTumbleFreeze:       150,
  /** Screen shake duration. */
  fsScreenShake:        320,
  /** White flash overlay. */
  fsFlash:              260,
  /** Scatter pulse continued during reveal. */
  fsScatterPulse:       800,
  /** "FREE SPINS!" zoom-in. */
  fsTitleZoom:          620,
  /** Particle storm duration. */
  fsParticleStorm:     2500,
  /** Auto-continue to first FS spin. */
  fsAutoContinue:      3200,

  // ─── Free spins gameplay ───────────────────────────────────────
  /** Retrigger "+5 FREE SPINS" animation. */
  fsRetrigger:         1600,

  // ─── Win celebrations (tier-bound; not turbo-scaled) ───────────
  /** Counter sayım for normal (<25×). */
  countNormal:          700,
  /** Big Win (25–50×). */
  countBig:            2200,
  /** Huge Win (50–100×). */
  countHuge:           3400,
  /** Mega Win (100–500×). */
  countMega:           5000,
  /** Super Mega Win (500×+). */
  countSuperMega:      7500,

  // ─── UI micro-interactions ─────────────────────────────────────
  /** Bet +/− value flip pulse. */
  betFlash:             180,
  /** Button press scale-down. */
  buttonPress:           80,
  /** Hover glow expand. */
  hoverGlow:            200,
  /** Ripple expand. */
  ripple:               400,
  /** Long-press auto-repeat first delay. */
  longPressInitial:     300,
  /** Long-press auto-repeat interval. */
  longPressInterval:    150,
  /** Long-press final fast interval after acceleration. */
  longPressFinal:        50,

  // ─── Background ambient ────────────────────────────────────────
  /** Idle particle drift speed (full cycle). */
  ambientParticleDrift: 18000,
  /** Spin button idle pulse. */
  spinIdlePulse:       2000,
} as const;

/** Big-win tier thresholds in × bet multiplier. */
export const TIER_THRESHOLDS = {
  big:        25,
  huge:       50,
  mega:      100,
  superMega: 500,
} as const;

/** Tier durations + extra UI behaviour. */
export const TIER_FEATURES = {
  big: {
    countMs: DURATIONS.countBig,
    overlayOpacity: 0,         // no full overlay
    typographyScale: 1.0,
    addInstrument: 'trumpet',
  },
  huge: {
    countMs: DURATIONS.countHuge,
    overlayOpacity: 0.35,
    typographyScale: 1.12,
    addInstrument: 'brass',
  },
  mega: {
    countMs: DURATIONS.countMega,
    overlayOpacity: 0.62,
    typographyScale: 1.25,
    addInstrument: 'choir+timpani',
  },
  superMega: {
    countMs: DURATIONS.countSuperMega,
    overlayOpacity: 0.78,
    typographyScale: 1.4,
    addInstrument: 'full-orchestra',
  },
} as const;

/** Apply turbo scale to a base duration. Celebrations bypass via opt-out. */
export function turbo(ms: number, isCelebration = false): number {
  if (isCelebration) return ms;
  return ms;
}

/** Helper — call with current turbo flag. */
export function maybeTurbo(ms: number, isTurbo: boolean, isCelebration = false): number {
  if (isCelebration || !isTurbo) return ms;
  return Math.round(ms * TURBO_SCALE);
}

/** Per-symbol rarity tint for win glow halo. */
export const SYMBOL_TINT: Record<string, string> = {
  karambit:   '#fbbf24',
  awp:        '#a855f7',
  ak47:       '#ec4899',
  m4a4:       '#3b82f6',
  deagle:     '#06b6d4',
  usps:       '#84cc16',
  glock:      '#94a3b8',
  p250:       '#64748b',
  fiveseven:  '#475569',
  scatter:    '#fbbf24',
  multiplier: '#10b981',
};

/** Per-column landing pitch shift (Hz offset for sound design). */
export const COLUMN_PITCH_HZ = [0, 15, 30, 45, 60, 75] as const;

/** Particle count tuned for desktop. Mobile halves automatically. */
export const PARTICLE_COUNTS = {
  winBurst:        8,
  popFragments:   10,
  fsStorm:       100,
  ambientIdle:    20,
  bigWinConfetti: 40,
  megaWinConfetti: 80,
} as const;
