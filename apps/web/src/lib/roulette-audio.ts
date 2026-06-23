'use client';

/**
 * Roulette sesleri — Web Audio API ile sentetik.
 *
 * Crash audio'daki ensureContext/master gain pattern'i ile aynı yapı kullanır
 * ama paylaşılmaz — her oyunun kendi mute toggle'ı var, gelecekte oyunlar arası
 * mute consolide edersek burada bir interop yapılır.
 *
 * Sesler:
 *   place    — bahis koyma (soft thud)
 *   spinTick — wheel'in slot geçişi sırasındaki "tik tik" — pitch wheel hızına bağlı
 *   spinWhoosh — spin başlangıç (rüzgar sesi)
 *   win      — kazanç cha-ching (Crash'teki gibi multi-layer)
 *   loss     — kaybetme (kısa düşük tonlu blip)
 *   countdown — son 3 saniye blip
 *   click    — UI tap
 */

const STORAGE_KEY = 'cc-roulette-muted';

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
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  startAt?: number;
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

function noise(durSec: number, opts: {
  gain?: number;
  filterFreq?: number;
  filterSweepTo?: number;
  startAt?: number;
} = {}): void {
  const c = ensureContext();
  if (c === null || masterGain === null) return;
  const { gain = 0.3, filterFreq = 1200, filterSweepTo, startAt = 0 } = opts;
  const t0 = c.currentTime + startAt;
  const sampleRate = c.sampleRate;
  const buf = c.createBuffer(1, Math.floor(sampleRate * durSec), sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, t0);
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
// Public SFX
// ============================================================

export function sfxClick(): void {
  if (isMuted()) return;
  note(1800, 0.04, { type: 'sine', gain: 0.08, attack: 0.001, release: 0.02 });
}

export function sfxPlace(): void {
  if (isMuted()) return;
  note(140, 0.12, { type: 'triangle', gain: 0.18, attack: 0.005, release: 0.08 });
  note(280, 0.08, { type: 'sine', gain: 0.10, attack: 0.005, release: 0.05, startAt: 0.02 });
}

export function sfxCountdown(): void {
  if (isMuted()) return;
  note(880, 0.06, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.04 });
}

/**
 * Spin başlangıç whoosh — rüzgar/sürtünme efekti.
 * SPINNING fazına geçişte bir kez çalınır.
 */
export function sfxSpinStart(): void {
  if (isMuted()) return;
  // Filtered noise sweep — alçaktan yükseğe doğru
  noise(0.6, { gain: 0.20, filterFreq: 400, filterSweepTo: 2400 });
  // Düşük rumble katmanı
  note(80, 0.5, { type: 'sine', gain: 0.10, attack: 0.05, release: 0.30 });
  note(120, 0.4, { type: 'triangle', gain: 0.06, attack: 0.05, release: 0.25, startAt: 0.05 });
}

/**
 * Wheel slot geçiş tik sesi — spin sırasında her bir slot pointer'dan geçtikçe çalınır.
 * Pitch wheel hızına bağlı: hızlıyken yüksek (~1200Hz), yavaşlarken düşük (~600Hz).
 */
export function sfxSpinTick(velocity = 1): void {
  if (isMuted()) return;
  // velocity 0..1 — 1 = hızlı, 0 = neredeyse durmuş
  const pitch = 600 + velocity * 600;
  const gain = 0.04 + velocity * 0.04;
  note(pitch, 0.05, { type: 'square', gain, attack: 0.001, release: 0.03 });
}

/**
 * Spin son blip — wheel slot üzerine "klink" oturma sesi.
 */
export function sfxSpinLand(): void {
  if (isMuted()) return;
  note(440, 0.10, { type: 'sine', gain: 0.16, attack: 0.001, release: 0.08 });
  note(880, 0.08, { type: 'sine', gain: 0.10, attack: 0.001, release: 0.06, startAt: 0.02 });
  note(220, 0.16, { type: 'triangle', gain: 0.08, attack: 0.002, release: 0.12 });
}

/**
 * Kazanç — kasa cha-ching. Crash sayfasındaki sfxCashout ile birebir aynı karakter.
 */
export function sfxWin(mult: number): void {
  if (isMuted()) return;

  // Layer 1: Coin clink
  note(2400, 0.08, { type: 'square', gain: 0.05, attack: 0.001, release: 0.05, startAt: 0 });
  note(3200, 0.10, { type: 'sine', gain: 0.07, attack: 0.001, release: 0.08, startAt: 0.005 });
  note(4800, 0.06, { type: 'sine', gain: 0.04, attack: 0.001, release: 0.05, startAt: 0.01 });

  // Layer 2: Bell arpeggio
  const notes = [523, 659, 784, 1047];
  const count = mult >= 5 ? 4 : mult >= 2 ? 3 : 2;
  const gap = 0.06;
  const arpStart = 0.04;
  for (let i = 0; i < count; i++) {
    note(notes[i]!, 0.22, { type: 'sine', gain: 0.20, attack: 0.003, release: 0.14, startAt: arpStart + i * gap });
    note(notes[i]! * 2, 0.18, { type: 'sine', gain: 0.10, attack: 0.002, release: 0.12, startAt: arpStart + i * gap });
    note(notes[i]! * 1.5, 0.14, { type: 'triangle', gain: 0.04, attack: 0.003, release: 0.10, startAt: arpStart + i * gap });
  }

  // Layer 3: Bass thud
  note(80, 0.18, { type: 'sine', gain: 0.18, attack: 0.005, release: 0.12, startAt: 0 });
  note(160, 0.14, { type: 'triangle', gain: 0.08, attack: 0.005, release: 0.10, startAt: 0 });

  // Layer 4: Coin shower (5×+)
  if (mult >= 5) {
    for (let i = 0; i < 6; i++) {
      const t = 0.20 + Math.random() * 0.50;
      const pitch = 2000 + Math.random() * 1800;
      note(pitch, 0.04, { type: 'square', gain: 0.04, attack: 0.001, release: 0.03, startAt: t });
      note(pitch * 1.3, 0.06, { type: 'sine', gain: 0.05, attack: 0.001, release: 0.05, startAt: t + 0.005 });
    }
    note(2093, 0.40, { type: 'sine', gain: 0.06, attack: 0.05, release: 0.30, startAt: arpStart + count * gap });
  }
}

/**
 * Kayıp — kısa düşük tonlu blip (sönük "bummm").
 */
export function sfxLoss(): void {
  if (isMuted()) return;
  note(200, 0.20, { type: 'triangle', gain: 0.14, attack: 0.005, release: 0.15 });
  note(150, 0.16, { type: 'sine', gain: 0.10, attack: 0.005, release: 0.12, startAt: 0.04 });
}
