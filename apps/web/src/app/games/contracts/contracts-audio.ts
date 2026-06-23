'use client';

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

/** Soft tick fired as carousel passes each tile. */
export function playTick(progress: number = 0.5): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  const gain = c.createGain();
  const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(660 + progress * 200, now);
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(2800, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.07, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
  osc.start(now); osc.stop(now + 0.2);
}

/** Cha-ching when contract resolves to a profitable skin. */
export function playWin(big: boolean = false): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const root = 523.25;
  [root, root * 1.26, root * 1.5, root * 2].forEach((freq, i) => {
    const t = now + i * 0.07;
    const osc = c.createOscillator();
    const gain = c.createGain();
    const lpf = c.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    lpf.type = 'lowpass'; lpf.frequency.setValueAtTime(4400, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(big ? 0.18 : 0.13, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 1.1 : 0.85));
    osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
    osc.start(t); osc.stop(t + 1.2);
  });
}

/** Soft sigh on loss (output value < input value). */
export function playLoss(): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const osc = c.createOscillator(); const gain = c.createGain(); const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(330, now);
  osc.frequency.exponentialRampToValueAtTime(220, now + 0.5);
  lpf.type = 'lowpass'; lpf.frequency.setValueAtTime(1800, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
  osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
  osc.start(now); osc.stop(now + 0.65);
}

export function playAnticipation(durationMs: number = 400): void {
  if (muted) return;
  const c = getCtx(); if (c === null) return;
  const now = c.currentTime;
  const dur = durationMs / 1000;
  const osc = c.createOscillator(); const gain = c.createGain(); const lpf = c.createBiquadFilter();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(80, now);
  osc.frequency.linearRampToValueAtTime(110, now + dur);
  lpf.type = 'lowpass'; lpf.frequency.setValueAtTime(360, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.11, now + 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(lpf); lpf.connect(gain); gain.connect(c.destination);
  osc.start(now); osc.stop(now + dur + 0.05);
}
