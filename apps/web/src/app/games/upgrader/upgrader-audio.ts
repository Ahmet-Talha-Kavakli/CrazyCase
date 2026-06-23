'use client';

/**
 * Apple-vari soft audio for the upgrader.
 *
 * Uses Web Audio API with sine waves + lowpass filtering for a clean,
 * non-abrasive feel. No square / sawtooth synths.
 *
 * - chime: high-pitched bell-like tick fired each gauge breath cycle
 * - win: warm "cha-ching" — coin-bag chime made of overlapping sine arpeggio
 * - loss: short descending breath, no harsh edge
 * - anticipation: barely-audible low rumble during the pre-spin pause
 */

let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx === null) {
    try {
      const AC = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC === undefined) return null;
      ctx = new AC();
    } catch { return null; }
  }
  return ctx;
}

export function setMuted(m: boolean): void { muted = m; }
export function unlockAudio(): void {
  const c = getCtx();
  if (c !== null && c.state === 'suspended') void c.resume();
}

/**
 * Soft bell-like chime. Pure sine wave + lowpass filter.
 * pitch shifts slightly per cycle for variation (not abrasive).
 */
export function playChime(cycle: number = 0): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  // Slight pitch variation per cycle so successive chimes don't feel monotone.
  const base = 880 + (cycle % 3) * 110; // A5, ~B5, ~C#6
  const osc = c.createOscillator();
  const gain = c.createGain();
  const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(base, now);
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(3200, now);
  lpf.Q.setValueAtTime(1.4, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.10, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
  osc.connect(lpf);
  lpf.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + 0.36);
}

/**
 * Cha-ching style win sound. A warm major arpeggio (C-E-G-C octave up) +
 * subtle reverb-feel via overlapping tails.
 */
export function playWin(big: boolean = false): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const root = 523.25; // C5
  const notes = [root, root * 1.26, root * 1.5, root * 2]; // C5, E5, G5, C6
  notes.forEach((freq, i) => {
    const t = now + i * 0.07;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const lpf = c.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(4400, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(big ? 0.18 : 0.13, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 1.1 : 0.85));
    osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
    osc.start(t);
    osc.stop(t + 1.2);
  });
  // Coin sparkle — tiny high-pitched grain on top
  if (big) {
    [2200, 2640, 3300].forEach((freq, i) => {
      const t = now + 0.1 + i * 0.04;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.04, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain); gain.connect(c.destination);
      osc.start(t); osc.stop(t + 0.2);
    });
  }
}

/**
 * Loss — soft descending sigh, no harsh edge.
 */
export function playLoss(): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(330, now);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.5);
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(1800, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
  osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
  osc.start(now); osc.stop(now + 0.65);
}

/**
 * Pre-spin anticipation — barely audible low rumble. Apple-style "tension"
 * without being a horror movie cue.
 */
export function playAnticipation(durationMs: number = 400): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const dur = durationMs / 1000;
  const osc = c.createOscillator();
  const gain = c.createGain();
  const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(80, now);
  osc.frequency.linearRampToValueAtTime(110, now + dur);
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(360, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
  osc.start(now); osc.stop(now + dur + 0.05);
}
