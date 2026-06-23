'use client';

type SoundName = 'roll-start' | 'win' | 'loss' | 'big-win' | 'drag';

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
    gain.gain.setValueAtTime(t.gain ?? 0.16, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + t.duration);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(start + t.duration + 0.02);
  }
}

function playNoise(duration: number, gain = 0.12): void {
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

export function playSound(name: SoundName): void {
  switch (name) {
    case 'roll-start':
      play([{ freq: 800, duration: 0.12, type: 'triangle', gain: 0.14, slideTo: 400 }]);
      playNoise(0.18, 0.06);
      return;
    case 'win':
      play([
        { freq: 660, duration: 0.1, type: 'triangle', gain: 0.18 },
        { freq: 880, duration: 0.14, type: 'triangle', gain: 0.18, delay: 0.07 },
        { freq: 1175, duration: 0.2, type: 'triangle', gain: 0.2, delay: 0.16 },
      ]);
      return;
    case 'big-win':
      play([
        { freq: 1046, duration: 0.16, type: 'sine', gain: 0.22, delay: 0 },
        { freq: 1318, duration: 0.18, type: 'sine', gain: 0.22, delay: 0.1 },
        { freq: 1568, duration: 0.22, type: 'sine', gain: 0.24, delay: 0.2 },
        { freq: 2093, duration: 0.32, type: 'sine', gain: 0.26, delay: 0.3 },
      ]);
      playNoise(0.4, 0.05);
      return;
    case 'loss':
      play([{ freq: 220, duration: 0.3, type: 'sawtooth', gain: 0.16, slideTo: 110 }]);
      return;
    case 'drag':
      play([{ freq: 1200, duration: 0.02, type: 'square', gain: 0.03 }]);
      return;
  }
}

export function setMuted(v: boolean): void {
  muted = v;
}
