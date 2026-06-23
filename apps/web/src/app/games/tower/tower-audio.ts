'use client';

/** Procedural Web Audio for Tower. */

type SoundName = 'hover' | 'step' | 'safe' | 'trap' | 'cashout' | 'big-win' | 'round-start';

let ctx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try {
      ctx = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

interface Tone {
  freq: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
  delay?: number;
}

function play(tones: Tone[]): void {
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

function playNoise(duration: number, gain = 0.15): void {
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

export function playSound(name: SoundName, opts: { safeRows?: number } = {}): void {
  switch (name) {
    case 'hover':
      play([{ freq: 1400, duration: 0.03, type: 'square', gain: 0.04 }]);
      return;
    case 'step':
      play([{ freq: 660, duration: 0.05, type: 'triangle', gain: 0.1 }]);
      return;
    case 'safe': {
      // Pitch climbs with every safe row → bigger payoff hint
      const base = 780 * Math.pow(2, Math.min(opts.safeRows ?? 0, 12) / 24);
      play([
        { freq: base, duration: 0.12, type: 'triangle', gain: 0.16 },
        { freq: base * 1.5, duration: 0.16, type: 'sine', gain: 0.12, delay: 0.05 },
      ]);
      return;
    }
    case 'trap':
      play([
        { freq: 200, duration: 0.5, type: 'sawtooth', gain: 0.28, slideTo: 50 },
        { freq: 110, duration: 0.55, type: 'sine', gain: 0.16, slideTo: 35 },
      ]);
      playNoise(0.55, 0.18);
      return;
    case 'cashout':
      play([
        { freq: 523, duration: 0.12, type: 'triangle', gain: 0.18 },
        { freq: 659, duration: 0.12, type: 'triangle', gain: 0.18, delay: 0.08 },
        { freq: 784, duration: 0.18, type: 'triangle', gain: 0.2, delay: 0.16 },
        { freq: 1046, duration: 0.28, type: 'triangle', gain: 0.22, delay: 0.26 },
      ]);
      return;
    case 'big-win':
      play([
        { freq: 1318, duration: 0.18, type: 'sine', gain: 0.2, delay: 0 },
        { freq: 1760, duration: 0.22, type: 'sine', gain: 0.22, delay: 0.12 },
        { freq: 2093, duration: 0.32, type: 'sine', gain: 0.24, delay: 0.24 },
      ]);
      playNoise(0.5, 0.06);
      return;
    case 'round-start':
      play([{ freq: 440, duration: 0.18, type: 'triangle', gain: 0.1, slideTo: 660 }]);
      return;
  }
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}
