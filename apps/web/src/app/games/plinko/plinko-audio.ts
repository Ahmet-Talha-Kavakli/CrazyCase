'use client';

const STORAGE_KEY = 'cc-plinko-muted';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx === null) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function isMuted(): boolean {
  if (typeof window === 'undefined') return true;
  try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

export function setMuted(muted: boolean): void {
  try { window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
}

export function getMuted(): boolean { return isMuted(); }
export function unlockAudio(): void { ensureContext(); }

function note(freq: number, durSec: number, opts: {
  type?: OscillatorType; gain?: number; attack?: number; release?: number; startAt?: number;
} = {}): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const { type = 'sine', gain = 0.2, attack = 0.005, release = 0.05, startAt = 0 } = opts;
  const t0 = c.currentTime + startAt;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = 0;
  g.gain.linearRampToValueAtTime(gain, t0 + attack);
  g.gain.linearRampToValueAtTime(gain * 0.7, t0 + durSec - release);
  g.gain.linearRampToValueAtTime(0, t0 + durSec);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + durSec + 0.01);
}

export function sfxClick(): void {
  if (isMuted()) return;
  note(1800, 0.04, { type: 'sine', gain: 0.08, attack: 0.001, release: 0.02 });
}

export function sfxDrop(): void {
  if (isMuted()) return;
  note(220, 0.10, { type: 'triangle', gain: 0.18, attack: 0.002, release: 0.06 });
  note(440, 0.06, { type: 'sine', gain: 0.10, attack: 0.001, release: 0.05, startAt: 0.02 });
}

export function sfxPeg(rowProgress: number): void {
  if (isMuted()) return;
  // Pitch row'a göre değişir — düşerken daha hafif tonlu
  const pitch = 900 + (1 - rowProgress) * 700;
  const gain = 0.045 + (1 - rowProgress) * 0.025;
  note(pitch, 0.04, { type: 'square', gain, attack: 0.001, release: 0.03 });
  note(pitch * 1.8, 0.025, { type: 'sine', gain: gain * 0.5, attack: 0.001, release: 0.02 });
}

export function sfxLand(multiplier: number): void {
  if (isMuted()) return;
  if (multiplier >= 10) {
    note(523, 0.16, { type: 'sine', gain: 0.20, attack: 0.003, release: 0.12 });
    note(659, 0.16, { type: 'sine', gain: 0.16, attack: 0.003, release: 0.12, startAt: 0.04 });
    note(784, 0.20, { type: 'sine', gain: 0.16, attack: 0.003, release: 0.14, startAt: 0.08 });
    note(1047, 0.24, { type: 'sine', gain: 0.14, attack: 0.003, release: 0.18, startAt: 0.12 });
    if (multiplier >= 100) {
      for (let i = 0; i < 6; i++) {
        const t = 0.20 + Math.random() * 0.4;
        const p = 2000 + Math.random() * 1800;
        note(p, 0.05, { type: 'square', gain: 0.04, attack: 0.001, release: 0.04, startAt: t });
      }
    }
  } else if (multiplier >= 1) {
    note(440, 0.10, { type: 'sine', gain: 0.14, attack: 0.002, release: 0.08 });
    note(660, 0.08, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.06, startAt: 0.03 });
  } else {
    note(180, 0.18, { type: 'triangle', gain: 0.14, attack: 0.005, release: 0.14 });
    note(120, 0.16, { type: 'sine', gain: 0.10, attack: 0.005, release: 0.12, startAt: 0.04 });
  }
}
