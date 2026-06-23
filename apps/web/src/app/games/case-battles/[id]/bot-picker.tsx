'use client';

import { useState } from 'react';
import { Bot, Loader2, X } from 'lucide-react';
import { BOT_NAMES } from '@/lib/case-battles-shared';

interface Props {
  /** Names already taken in the lobby — disabled in the picker. */
  takenNames: Set<string>;
  busy: boolean;
  onClose: () => void;
  onPick: (preferredName: string | undefined) => void;
}

/**
 * Bot picker drawer — choose a specific bot from the roster, or hit "Rastgele"
 * to let the server pick. Each bot has a deterministic avatar colour seeded
 * from its name so picks feel like distinct opponents.
 */
export function BotPicker({ takenNames, busy, onClose, onPick }: Props) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-[680px] flex-col overflow-hidden rounded-[18px] border shadow-2xl"
        style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--color-border-default)' }}
        >
          <div>
            <div className="text-[16px] font-extrabold" style={{ color: 'var(--color-label-primary)' }}>
              Bot Seç
            </div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--color-label-tertiary)' }}>
              Boş slota karşı oynayacak botu seç.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] p-2 transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            aria-label="Kapat"
          >
            <X size={16} style={{ color: 'var(--color-label-secondary)' }} />
          </button>
        </div>

        <div className="grid gap-2 p-5" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))' }}>
          {BOT_NAMES.map((name) => {
            const tag = `Bot ${name}`;
            const taken = takenNames.has(tag);
            const isSelected = selected === name;
            const colour = botColour(name);
            return (
              <button
                key={name}
                type="button"
                disabled={taken}
                onClick={() => setSelected(name)}
                className="group relative flex flex-col items-center gap-2 rounded-[12px] border p-3 transition-all disabled:cursor-not-allowed disabled:opacity-30"
                style={{
                  background: isSelected ? 'rgba(0,122,255,0.10)' : 'var(--color-surface-tertiary)',
                  borderColor: isSelected ? 'var(--color-accent)' : 'var(--color-border-default)',
                  boxShadow: isSelected ? '0 0 0 1px var(--color-accent) inset' : 'none',
                }}
              >
                <div
                  className="flex size-12 items-center justify-center rounded-full text-white shadow-md transition-transform group-hover:scale-105"
                  style={{ background: colour }}
                >
                  <Bot size={20} />
                </div>
                <div className="text-[12px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
                  {name}
                </div>
              </button>
            );
          })}
        </div>

        <div
          className="flex shrink-0 items-center justify-between gap-3 border-t px-5 py-4"
          style={{ borderColor: 'var(--color-border-default)' }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => onPick(undefined)}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border px-4 text-[12px] font-bold transition-colors hover:bg-[color:var(--color-surface-secondary)] disabled:opacity-40"
            style={{
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-secondary)',
            }}
          >
            Rastgele Bot
          </button>
          <button
            type="button"
            disabled={busy || selected === null}
            onClick={() => onPick(selected ?? undefined)}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] px-5 text-[13px] font-extrabold disabled:opacity-40"
            style={{ background: 'var(--color-accent)', color: 'var(--color-label-inverted)' }}
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {selected !== null ? `${selected} ekle` : 'Bir bot seç'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Deterministic per-bot avatar colour — same input always gives same colour. */
function botColour(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `linear-gradient(135deg, hsl(${hue} 65% 52%), hsl(${(hue + 30) % 360} 60% 42%))`;
}
