'use client';

/**
 * Crash sesleri — Web Audio API ile sentetik üretilir.
 * Hiçbir asset dosyası kullanmaz, gecikme yoktur, mute state localStorage'da tutulur.
 *
 * Sesler:
 *   click       — quick UI tap (kısa sine pop)
 *   tick        — multiplier milestone (1.5×, 2×, 5×, 10×) crisp tick
 *   cashout     — "cha-ching" (iki nota arpeggio + reverb)
 *   crash       — boğuk patlama (white noise + low pitch sweep)
 *   countdown   — son 3 saniye geri sayım blip
 *   bet         — bahis koyma onayı (soft thud)
 *   win-big     — büyük kazanç fanfare (3 nota üst arpeggio)
 */

const STORAGE_KEY = 'cc-crash-muted';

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
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

function isMuted(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
}

export function getMuted(): boolean {
  return isMuted();
}

/** Tek osilatör not — saf ton + zarflama. */
function note(freq: number, durSec: number, opts: {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  startAt?: number;
  detune?: number;
} = {}): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const {
    type = 'sine',
    gain = 0.2,
    attack = 0.005,
    release = 0.05,
    startAt = 0,
    detune = 0,
  } = opts;
  const t0 = c.currentTime + startAt;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  osc.detune.value = detune;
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

/** Frekans sweep — patlama efektleri için. */
function sweep(f0: number, f1: number, durSec: number, opts: {
  type?: OscillatorType;
  gain?: number;
  startAt?: number;
} = {}): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const { type = 'sawtooth', gain = 0.2, startAt = 0 } = opts;
  const t0 = c.currentTime + startAt;
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + durSec);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
  osc.connect(g);
  g.connect(masterGain);
  osc.start(t0);
  osc.stop(t0 + durSec + 0.02);
}

/** Filtreli white noise — patlama, vuruş efektleri. */
function noise(durSec: number, opts: {
  gain?: number;
  filterFreq?: number;
  filterQ?: number;
  filterSweepTo?: number;
  startAt?: number;
} = {}): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const {
    gain = 0.3,
    filterFreq = 1200,
    filterQ = 1,
    filterSweepTo,
    startAt = 0,
  } = opts;
  const t0 = c.currentTime + startAt;
  const sampleRate = c.sampleRate;
  const buf = c.createBuffer(1, Math.floor(sampleRate * durSec), sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, t0);
  filter.Q.value = filterQ;
  if (filterSweepTo !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, filterSweepTo), t0 + durSec);
  }
  const g = c.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + durSec);
  src.connect(filter);
  filter.connect(g);
  g.connect(masterGain);
  src.start(t0);
  src.stop(t0 + durSec + 0.02);
}

// ============================================================
// Public sound effects
// ============================================================

export function sfxClick(): void {
  if (isMuted()) return;
  note(1800, 0.04, { type: 'sine', gain: 0.08, attack: 0.001, release: 0.02 });
}

export function sfxBet(): void {
  if (isMuted()) return;
  // soft thud + confirm
  note(140, 0.12, { type: 'triangle', gain: 0.18, attack: 0.005, release: 0.08 });
  note(280, 0.08, { type: 'sine', gain: 0.10, attack: 0.005, release: 0.05, startAt: 0.02 });
}

/** Multiplier milestone — 1.5×, 2×, 5×, 10× hit. */
export function sfxMilestone(level: 'small' | 'medium' | 'big' = 'small'): void {
  if (isMuted()) return;
  const base = level === 'big' ? 880 : level === 'medium' ? 660 : 520;
  note(base, 0.06, { type: 'sine', gain: 0.12, attack: 0.002, release: 0.04 });
  note(base * 1.5, 0.06, { type: 'sine', gain: 0.08, attack: 0.002, release: 0.04, startAt: 0.025 });
}

/** Cashout — klasik kasa "cha-ching": coin clink + bell arpeggio + bass thud. */
export function sfxCashout(mult: number): void {
  if (isMuted()) return;

  // === Layer 1: Coin clink (bright metallic ting) ===
  // Üst üste 2 high-frequency square + sine harmonics → metalik "tin" karakteri
  note(2400, 0.08, { type: 'square', gain: 0.05, attack: 0.001, release: 0.05, startAt: 0 });
  note(3200, 0.10, { type: 'sine', gain: 0.07, attack: 0.001, release: 0.08, startAt: 0.005 });
  note(4800, 0.06, { type: 'sine', gain: 0.04, attack: 0.001, release: 0.05, startAt: 0.01 });

  // === Layer 2: Cash register "ka-ching" bell — C major arpeggio ===
  // Mevcut sistemin müzikal tarafı: kazancın büyüklüğüne göre nota sayısı
  const notes = [523, 659, 784, 1047]; // C5 E5 G5 C6
  const count = mult >= 5 ? 4 : mult >= 2 ? 3 : 2;
  const gap = 0.06;
  const arpStart = 0.04; // coin clink'in hemen ardından

  for (let i = 0; i < count; i++) {
    // Ana nota — yumuşak sine
    note(notes[i]!, 0.22, {
      type: 'sine',
      gain: 0.20,
      attack: 0.003,
      release: 0.14,
      startAt: arpStart + i * gap,
    });
    // Octave bell harmonic (klasik "ding" karakteri)
    note(notes[i]! * 2, 0.18, {
      type: 'sine',
      gain: 0.10,
      attack: 0.002,
      release: 0.12,
      startAt: arpStart + i * gap,
    });
    // Triangle harmonic (sıcaklık)
    note(notes[i]! * 1.5, 0.14, {
      type: 'triangle',
      gain: 0.04,
      attack: 0.003,
      release: 0.10,
      startAt: arpStart + i * gap,
    });
  }

  // === Layer 3: Bass thud (kasa açılma / "dolu" hissi) ===
  note(80, 0.18, { type: 'sine', gain: 0.18, attack: 0.005, release: 0.12, startAt: 0 });
  note(160, 0.14, { type: 'triangle', gain: 0.08, attack: 0.005, release: 0.10, startAt: 0 });

  // === Layer 4: Coin shower (büyük kazançta — birden çok coin clink) ===
  if (mult >= 5) {
    for (let i = 0; i < 5; i++) {
      const t = 0.20 + Math.random() * 0.40;
      const pitch = 2000 + Math.random() * 1800;
      note(pitch, 0.04, { type: 'square', gain: 0.04, attack: 0.001, release: 0.03, startAt: t });
      note(pitch * 1.3, 0.06, { type: 'sine', gain: 0.05, attack: 0.001, release: 0.05, startAt: t + 0.005 });
    }
    // High shimmer
    note(2093, 0.40, { type: 'sine', gain: 0.06, attack: 0.05, release: 0.30, startAt: arpStart + count * gap });
  }
}

/** Crash patlama — düşük noise + descending sweep. */
export function sfxCrash(): void {
  if (isMuted()) return;
  // Boom layer 1: filtered noise burst
  noise(0.45, { gain: 0.35, filterFreq: 1800, filterQ: 0.8, filterSweepTo: 80 });
  // Boom layer 2: descending pitch
  sweep(220, 50, 0.35, { type: 'sawtooth', gain: 0.18 });
  // Click attack
  noise(0.03, { gain: 0.30, filterFreq: 4000, filterQ: 1 });
}

/** Countdown blip — son saniyeler. */
export function sfxCountdown(): void {
  if (isMuted()) return;
  note(880, 0.06, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.04 });
}

/** Round start (running'e geçiş) — engine kalkışı. */
export function sfxRoundStart(): void {
  if (isMuted()) return;
  sweep(120, 320, 0.30, { type: 'triangle', gain: 0.12 });
  note(660, 0.12, { type: 'sine', gain: 0.08, attack: 0.002, release: 0.08, startAt: 0.20 });
}

/** Big win fanfare — büyük cashout için ek tabaka. */
export function sfxBigWin(): void {
  if (isMuted()) return;
  const notes = [523, 659, 784, 1047, 1319];
  for (let i = 0; i < notes.length; i++) {
    note(notes[i]!, 0.30, { type: 'sine', gain: 0.18, attack: 0.005, release: 0.20, startAt: i * 0.08 });
    note(notes[i]! * 2, 0.20, { type: 'triangle', gain: 0.08, attack: 0.005, release: 0.15, startAt: i * 0.08 });
  }
}

/** First user interaction unlocks Web Audio context on iOS/Safari. */
export function unlockAudio(): void {
  ensureContext();
}

// ============================================================
// Rising tone — running phase boyunca sürekli çalan ton.
// Multiplier yükseldikçe frekansı artar (engine kalkış hissi).
// ============================================================

/**
 * Rising tone — "tick" pattern.
 *
 * Sürekli ton yerine: her ~140-220ms'de bir kısa, yumuşak "tik" çalar.
 * Multiplier yükseldikçe tik aralığı kısalır (heart-rate gibi),
 * tik tonu hafifçe pitch up olur. Karakteri saat tıklaması / kalp atışı:
 * dolu, gergin, ama hiç tıkırdamayan/zırlamayan sakin bir feedback.
 *
 * Bu yaklaşımı Aviator, Roobet Crash gibi modern crash oyunları kullanır —
 * sürekli drone yerine ritmik tick = "yükseliyor" hissi verir, kulağı yormaz.
 */

interface RisingTone {
  intervalId: ReturnType<typeof setInterval> | null;
  currentMultiplier: number;
  active: boolean;
}

let risingTone: RisingTone | null = null;
let nextTickAt = 0;

/** Tek bir tik sesi — pitch parametresi multiplier'a göre değişir. */
function playTick(pitchHz: number, intensity: number): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const t0 = c.currentTime;

  // Pluck benzeri: hızlı attack, kısa decay
  const osc = c.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = pitchHz;

  // Hafif lowpass — sertlik almasın
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  filter.Q.value = 0.5;

  const g = c.createGain();
  const peak = 0.035 + intensity * 0.025; // 0.035 → 0.06 arası
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);

  osc.connect(filter);
  filter.connect(g);
  g.connect(masterGain);

  osc.start(t0);
  osc.stop(t0 + 0.10);
}

export function startRisingTone(): void {
  if (isMuted()) return;
  const c = ensureContext();
  if (c === null) return;
  if (risingTone !== null && risingTone.active) return;

  risingTone = { intervalId: null, currentMultiplier: 1.0, active: true };
  nextTickAt = performance.now() + 220; // ilk tick için 220ms bekle

  // 16ms scheduler — her frame next-tick zamanını kontrol et
  const scheduler = setInterval(() => {
    if (risingTone === null || !risingTone.active) return;
    if (isMuted()) return;
    const now = performance.now();
    if (now >= nextTickAt) {
      const m = Math.max(1, risingTone.currentMultiplier);
      // Pitch: 440Hz → 880Hz arası, log scale
      const pitch = 440 + Math.min(1, Math.log2(m) / 4) * 440;
      // Intensity: yüksek multiplier'da daha güçlü
      const intensity = Math.min(1, Math.log2(m) / 4);
      playTick(pitch, intensity);

      // Aralık: 1×'te 360ms, 2×'te 240ms, 5×'te 140ms, 10×+ → 100ms
      // Heart-rate metaforu: yükseldikçe hızlanır ama panik yapmaz
      const intervalMs = Math.max(100, 360 - Math.log2(m) * 80);
      nextTickAt = now + intervalMs;
    }
  }, 16);

  risingTone.intervalId = scheduler;
}

export function updateRisingTone(multiplier: number): void {
  if (risingTone === null) return;
  risingTone.currentMultiplier = multiplier;
}

export function stopRisingTone(): void {
  if (risingTone === null) return;
  risingTone.active = false;
  if (risingTone.intervalId !== null) {
    clearInterval(risingTone.intervalId);
  }
  risingTone = null;
}
