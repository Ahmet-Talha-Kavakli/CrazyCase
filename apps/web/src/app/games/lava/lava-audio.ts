'use client';

/**
 * Lightweight Web Audio sound effects — all generated procedurally so we don't
 * need to ship audio files. Each sound is a short oscillator + envelope; the
 * AudioContext is created lazily on first user interaction (browsers require
 * a user gesture before audio can play).
 */

type SoundName =
  | 'cell-select'
  | 'chip-drop'
  | 'tick'
  | 'reveal-start'
  | 'win'
  | 'bust'
  | 'round-start'
  | 'life-burn';

let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

interface Tone {
  freq: number;
  duration: number;
  type?: OscillatorType;
  /** Linear gain ramp from this peak to 0 over duration. */
  gain?: number;
  /** Optional pitch slide end frequency. */
  slideTo?: number;
  /** Delay before playing (s). */
  delay?: number;
}

function play(tones: Tone[]) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime;
  for (const t of tones) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = t.type ?? 'sine';
    const start = now + (t.delay ?? 0);
    osc.frequency.setValueAtTime(t.freq, start);
    if (t.slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, t.slideTo), start + t.duration);
    }
    gain.gain.setValueAtTime(t.gain ?? 0.18, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + t.duration);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(start + t.duration + 0.02);
  }
}

function playNoise(duration: number, gain = 0.15) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * duration), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  const src = c.createBufferSource();
  const g = c.createGain();
  src.buffer = buf;
  g.gain.value = gain;
  src.connect(g).connect(c.destination);
  src.start();
}

const RECIPES: Record<SoundName, () => void> = {
  'cell-select': () => play([{ freq: 660, duration: 0.06, type: 'triangle', gain: 0.12 }]),
  'chip-drop': () =>
    play([
      { freq: 880, duration: 0.05, type: 'square', gain: 0.1 },
      { freq: 440, duration: 0.08, type: 'square', gain: 0.1, delay: 0.04 },
    ]),
  tick: () => play([{ freq: 1200, duration: 0.04, type: 'square', gain: 0.08 }]),
  'reveal-start': () => {
    play([{ freq: 220, duration: 0.5, type: 'sawtooth', gain: 0.15, slideTo: 80 }]);
    playNoise(0.35, 0.08);
  },
  win: () => {
    play([
      { freq: 523, duration: 0.12, type: 'triangle', gain: 0.16, delay: 0 },
      { freq: 659, duration: 0.12, type: 'triangle', gain: 0.16, delay: 0.08 },
      { freq: 784, duration: 0.18, type: 'triangle', gain: 0.18, delay: 0.16 },
      { freq: 1046, duration: 0.3, type: 'triangle', gain: 0.2, delay: 0.28 },
    ]);
  },
  bust: () => {
    play([{ freq: 200, duration: 0.45, type: 'sawtooth', gain: 0.22, slideTo: 60 }]);
    playNoise(0.5, 0.14);
  },
  'round-start': () => play([{ freq: 440, duration: 0.18, type: 'triangle', gain: 0.1, slideTo: 660 }]),
  'life-burn': () =>
    play([
      { freq: 330, duration: 0.18, type: 'square', gain: 0.12 },
      { freq: 220, duration: 0.18, type: 'square', gain: 0.12, delay: 0.1 },
    ]),
};

export function playSound(name: SoundName) {
  const recipe = RECIPES[name];
  if (recipe) recipe();
}

export function setMuted(value: boolean) {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}
