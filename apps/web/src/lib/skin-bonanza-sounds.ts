'use client';

/**
 * Minimal audio manager for Skin Bonanza. Audio files are not yet generated
 * (ElevenLabs quota empty) — this module gracefully no-ops on missing files.
 * Once sounds are produced, drop them into /public/games/skin-bonanza/sounds/
 * and the existing hook calls will start playing them automatically.
 */

const ROOT = '/games/skin-bonanza/sounds';

const SOUND_PATHS: Record<string, string> = {
  spinStart:     `${ROOT}/spin-start.mp3`,
  reelLand:      `${ROOT}/reel-land.mp3`,
  pop1:          `${ROOT}/pop-1.mp3`,
  pop2:          `${ROOT}/pop-2.mp3`,
  pop3:          `${ROOT}/pop-3.mp3`,
  pop4:          `${ROOT}/pop-4.mp3`,
  cascade:       `${ROOT}/cascade.mp3`,
  winSmall:      `${ROOT}/win-small.mp3`,
  winMedium:     `${ROOT}/win-medium.mp3`,
  winBig:        `${ROOT}/win-big.mp3`,
  winMega:       `${ROOT}/win-mega.mp3`,
  multiplierDrop:`${ROOT}/multiplier-drop.mp3`,
  multiplierActive:`${ROOT}/multiplier-active.mp3`,
  fsTrigger:     `${ROOT}/fs-trigger.mp3`,
  fsAmbient:     `${ROOT}/fs-ambient.mp3`,
  click:         `${ROOT}/click.mp3`,
  toggle:        `${ROOT}/toggle.mp3`,
  bgmBase:       `${ROOT}/bgm-base.mp3`,
};

type SoundKey = keyof typeof SOUND_PATHS;

const cache = new Map<SoundKey, HTMLAudioElement>();
let muted = false;
let masterVolume = 0.6;

function load(key: SoundKey): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  let el = cache.get(key);
  if (!el) {
    el = new Audio(SOUND_PATHS[key]);
    el.preload = 'auto';
    cache.set(key, el);
  }
  return el;
}

export function preloadAll(): void {
  for (const k of Object.keys(SOUND_PATHS) as SoundKey[]) load(k);
}

export function playSound(key: SoundKey, volume = 1): void {
  if (muted) return;
  const el = load(key);
  if (!el) return;
  try {
    el.volume = Math.min(1, masterVolume * volume);
    el.currentTime = 0;
    el.play().catch(() => { /* missing file or autoplay block — silent fail */ });
  } catch { /* no-op */ }
}

export function playRandomPop(): void {
  const keys: SoundKey[] = ['pop1', 'pop2', 'pop3', 'pop4'];
  playSound(keys[Math.floor(Math.random() * keys.length)]!, 0.7);
}

export function setMuted(value: boolean): void { muted = value; }
export function getMuted(): boolean { return muted; }
export function setMasterVolume(v: number): void {
  masterVolume = Math.max(0, Math.min(1, v));
}

/** Loop a background music file at low volume. Returns a stop function. */
export function startLoop(key: SoundKey, volume = 0.3): () => void {
  const el = load(key);
  if (!el || muted) return () => undefined;
  try {
    el.loop = true;
    el.volume = Math.min(1, masterVolume * volume);
    el.currentTime = 0;
    el.play().catch(() => { /* silent */ });
  } catch { /* no-op */ }
  return () => {
    try { el.pause(); el.currentTime = 0; } catch { /* no-op */ }
  };
}
