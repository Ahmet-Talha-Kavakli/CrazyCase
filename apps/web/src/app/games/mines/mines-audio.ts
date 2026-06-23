'use client';

/**
 * Procedural sounds for Mines — no audio files shipped. Mirrors the lava-audio
 * pattern: a lazy AudioContext created on first user gesture, plus a recipe
 * registry of short oscillator/noise envelopes.
 *
 * Sound vocabulary:
 *   hover         — light tick when the cursor enters a closed tile
 *   tile-press    — confirm tap right before reveal
 *   gem           — bright sparkle on a safe reveal; pitch climbs with safeCount
 *   bomb          — low boom + noise burst when the player hits a mine
 *   bust-reveal   — fast staccato as remaining mines flip open after a bust
 *   cashout       — ascending arpeggio + sparkle on successful cashout
 *   big-win       — extra fanfare layered on top of cashout for >5× wins
 *   round-start   — soft chime when a new round begins
 *   countdown     — short blip
 */

type SoundName =
  | 'hover'
  | 'tile-press'
  | 'gem'
  | 'bomb'
  | 'bust-reveal'
  | 'cashout'
  | 'big-win'
  | 'round-start'
  | 'countdown';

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
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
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

/** Pitch shifts up by ~50 cents per safe reveal so longer streaks sound brighter. */
function gemFreq(safeCount: number): number {
  return 880 * Math.pow(2, Math.min(safeCount, 18) / 24);
}

export function playSound(name: SoundName, opts: { safeCount?: number } = {}): void {
  switch (name) {
    case 'hover':
      play([{ freq: 1500, duration: 0.03, type: 'square', gain: 0.04 }]);
      return;
    case 'tile-press':
      play([{ freq: 720, duration: 0.05, type: 'triangle', gain: 0.1 }]);
      return;
    case 'gem': {
      const base = gemFreq(opts.safeCount ?? 0);
      play([
        { freq: base, duration: 0.12, type: 'triangle', gain: 0.18 },
        { freq: base * 1.5, duration: 0.16, type: 'sine', gain: 0.12, delay: 0.04 },
        { freq: base * 2, duration: 0.22, type: 'sine', gain: 0.08, delay: 0.08 },
      ]);
      return;
    }
    case 'bomb':
      play([
        { freq: 180, duration: 0.45, type: 'sawtooth', gain: 0.28, slideTo: 50 },
        { freq: 90, duration: 0.5, type: 'sine', gain: 0.18, slideTo: 35 },
      ]);
      playNoise(0.55, 0.2);
      return;
    case 'bust-reveal':
      play([{ freq: 320, duration: 0.06, type: 'square', gain: 0.08 }]);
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
        { freq: 1318, duration: 0.18, type: 'sine', gain: 0.2, delay: 0.0 },
        { freq: 1760, duration: 0.22, type: 'sine', gain: 0.22, delay: 0.12 },
        { freq: 2093, duration: 0.32, type: 'sine', gain: 0.24, delay: 0.24 },
      ]);
      playNoise(0.5, 0.06);
      return;
    case 'round-start':
      play([{ freq: 440, duration: 0.18, type: 'triangle', gain: 0.1, slideTo: 660 }]);
      return;
    case 'countdown':
      play([{ freq: 1100, duration: 0.06, type: 'square', gain: 0.1 }]);
      return;
  }
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}
