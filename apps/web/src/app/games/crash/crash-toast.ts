'use client';

import { toast } from 'sonner';

/**
 * Crash sayfasına özel toast helper'ları.
 *
 * Felsefe:
 *   - Tek satır mesaj (description yok)
 *   - Tip'e göre sol kenarda renkli aksent şeridi + soft renkli arka plan:
 *       win    → yeşil  · kazanılan tutarlar
 *       loss   → kırmızı · patlamalar, bakiye yetersiz
 *       info   → mavi · diğer oyuncu bildirimleri
 *       warn   → turuncu · uyarılar (auto-bet durdu, vs)
 *
 * NOT: Global Toaster sonner config'i `!bg-...` ile important kullandığı için
 * inline style ile override edemiyoruz. Bu yüzden custom class koyup
 * crash-toast.css'te yine `!important` ile globalin üstüne yazıyoruz.
 */

type Tone = 'win' | 'loss' | 'info' | 'warn';

interface ToastOpts {
  duration?: number;
}

export function crashToast(tone: Tone, message: string, opts: ToastOpts = {}): void {
  toast(message, {
    duration: opts.duration ?? 2400,
    className: `crash-toast crash-toast-${tone}`,
  });
}

export const crashWin  = (msg: string, opts?: ToastOpts) => crashToast('win', msg, opts);
export const crashLoss = (msg: string, opts?: ToastOpts) => crashToast('loss', msg, opts);
export const crashInfo = (msg: string, opts?: ToastOpts) => crashToast('info', msg, opts);
export const crashWarn = (msg: string, opts?: ToastOpts) => crashToast('warn', msg, opts);
