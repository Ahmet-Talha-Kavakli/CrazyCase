'use client';

/**
 * Case opening audio engine — Mixkit MP3 samples loaded into Web Audio API.
 *
 * Why not <audio> elements: pooled AudioBuffer playback is instant (no
 * decode latency on click), supports overlapping ticks during a spin without
 * waiting for previous instances to finish, and lets us tweak gain/playback
 * rate per call without DOM thrash.
 *
 * Mute is persisted in localStorage and toggled from the UI.
 */

import type { SkinRarity } from '@/lib/case-opening';
import { RARITY_TIER } from './rarity';

const STORAGE_KEY = 'cc-case-muted';

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;

const SOUND_FILES = {
  spinStart: '/sounds/case/case-spin-start.mp3',
  tick: '/sounds/case/case-tick.mp3',
  buildup: '/sounds/case/case-buildup.mp3',
  snap: '/sounds/case/case-snap.mp3',
  revealCommon: '/sounds/case/case-reveal-common.mp3',
  revealRare: '/sounds/case/case-reveal-rare.mp3',
  revealJackpot: '/sounds/case/case-reveal-jackpot.mp3',
  sell: '/sounds/case/case-sell.mp3',
} as const;

type SoundKey = keyof typeof SOUND_FILES;

const buffers: Partial<Record<SoundKey, AudioBuffer>> = {};
const loadPromises: Partial<Record<SoundKey, Promise<AudioBuffer | null>>> = {};

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (ctx === null) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.85;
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

async function loadBuffer(key: SoundKey): Promise<AudioBuffer | null> {
  if (buffers[key] !== undefined) return buffers[key]!;
  if (loadPromises[key] !== undefined) return loadPromises[key]!;
  const c = ensureContext();
  if (c === null) return null;
  const promise = (async () => {
    try {
      const res = await fetch(SOUND_FILES[key], { cache: 'force-cache' });
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await c.decodeAudioData(arr);
      buffers[key] = buf;
      return buf;
    } catch {
      return null;
    }
  })();
  loadPromises[key] = promise;
  return promise;
}

/** Eagerly warm the cache. Called once on first user interaction. */
export function unlockAudio(): void {
  ensureContext();
  // Pre-fetch all buffers so first hit isn't blocked on network.
  (Object.keys(SOUND_FILES) as SoundKey[]).forEach((k) => void loadBuffer(k));
}

interface PlayOpts {
  gain?: number;          // 0..1.5, default 1
  playbackRate?: number;  // 0.5..2, default 1
  startAt?: number;       // sec offset within the buffer
  duration?: number;      // sec to play (truncate)
}

function play(key: SoundKey, opts: PlayOpts = {}): void {
  if (isMuted()) return;
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const buf = buffers[key];
  if (buf === undefined) {
    // Lazy-load on first call; subsequent plays are instant.
    void loadBuffer(key);
    return;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.playbackRate ?? 1;
  const g = c.createGain();
  g.gain.value = opts.gain ?? 1;
  src.connect(g);
  g.connect(masterGain);
  const when = c.currentTime;
  const offset = opts.startAt ?? 0;
  if (opts.duration !== undefined) {
    src.start(when, offset, opts.duration);
  } else {
    src.start(when, offset);
  }
}

// ---------------------------------------------------------------------------
// Public SFX
// ---------------------------------------------------------------------------

export function sfxClick(): void {
  play('tick', { gain: 0.4, playbackRate: 1.5 });
}

export function sfxSpinStart(): void {
  play('spinStart', { gain: 0.9 });
}

/** Tick during reel scroll. velocity 0..1; pitch tracks velocity. */
export function sfxTick(velocity: number): void {
  // Pitch up when fast, down when slowing — sounds like a mechanical wheel.
  const rate = 0.85 + velocity * 0.5;
  const gain = 0.35 + velocity * 0.25;
  play('tick', { gain, playbackRate: rate });
}

/** Buildup riser — fires once at ~70% of spin duration. */
export function sfxBuildup(durSec = 1.8): void {
  play('buildup', { gain: 0.7, duration: durSec });
}

/** Pointer lock — fires when spin lands on the winning item. */
export function sfxSnap(): void {
  play('snap', { gain: 0.85, playbackRate: 1.2 });
}

/** Rarity-tiered reveal. Common rarities use shorter samples, jackpot the full one. */
export function sfxReveal(rarity: SkinRarity): void {
  const tier = RARITY_TIER[rarity];
  if (tier <= 2) {
    // consumer / industrial / mil-spec — subtle blip
    play('revealCommon', { gain: 0.7 });
  } else if (tier === 3) {
    // restricted — soft chime, partial reveal sample at lower gain
    play('revealRare', { gain: 0.55, duration: 0.9 });
  } else if (tier === 4) {
    // classified — full chime
    play('revealRare', { gain: 0.9 });
  } else if (tier === 5) {
    // covert — dramatic
    play('revealJackpot', { gain: 0.85 });
  } else {
    // contraband / extraordinary — JACKPOT
    play('revealJackpot', { gain: 1.1 });
  }
}

export function sfxSell(): void {
  play('sell', { gain: 0.9 });
}

export function sfxKeep(): void {
  // Reuse rare chime softly for keep action
  play('revealRare', { gain: 0.45, playbackRate: 1.3, duration: 0.5 });
}
