'use client';

const STORAGE_KEY = 'cc-coinflip-muted';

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

export function sfxCreate(): void {
  if (isMuted()) return;
  note(440, 0.10, { type: 'sine', gain: 0.16, attack: 0.002, release: 0.07 });
  note(660, 0.08, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.06, startAt: 0.04 });
}

export function sfxJoin(): void {
  if (isMuted()) return;
  // Drum-roll-ish low boom
  note(80, 0.18, { type: 'sine', gain: 0.18, attack: 0.005, release: 0.14 });
  note(160, 0.14, { type: 'triangle', gain: 0.10, attack: 0.005, release: 0.10, startAt: 0.02 });
}

/** Spin sırasında her yarım turda kısa "tik" — pitch hıza göre. */
export function sfxSpinTick(velocity: number): void {
  if (isMuted()) return;
  const pitch = 500 + velocity * 800;
  const gain = 0.04 + velocity * 0.05;
  note(pitch, 0.04, { type: 'square', gain, attack: 0.001, release: 0.03 });
}

export function sfxLand(): void {
  if (isMuted()) return;
  note(440, 0.10, { type: 'sine', gain: 0.16, attack: 0.001, release: 0.08 });
  note(880, 0.08, { type: 'sine', gain: 0.10, attack: 0.001, release: 0.06, startAt: 0.02 });
}

export function sfxWin(mult: number): void {
  if (isMuted()) return;
  note(2400, 0.08, { type: 'square', gain: 0.05, attack: 0.001, release: 0.05 });
  note(3200, 0.10, { type: 'sine', gain: 0.07, attack: 0.001, release: 0.08, startAt: 0.005 });
  const notes = [523, 659, 784, 1047];
  const count = mult >= 5 ? 4 : 3;
  const gap = 0.06;
  for (let i = 0; i < count; i++) {
    note(notes[i]!, 0.22, { type: 'sine', gain: 0.20, attack: 0.003, release: 0.14, startAt: 0.04 + i * gap });
    note(notes[i]! * 2, 0.18, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.12, startAt: 0.04 + i * gap });
  }
  note(80, 0.18, { type: 'sine', gain: 0.18, attack: 0.005, release: 0.12 });
}

export function sfxLoss(): void {
  if (isMuted()) return;
  note(200, 0.20, { type: 'triangle', gain: 0.14, attack: 0.005, release: 0.15 });
  note(150, 0.16, { type: 'sine', gain: 0.10, attack: 0.005, release: 0.12, startAt: 0.04 });
}
