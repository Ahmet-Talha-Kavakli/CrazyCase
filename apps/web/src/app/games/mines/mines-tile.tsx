'use client';

import { Bomb, Gem } from 'lucide-react';
import { cn } from '@crazycase/ui/lib/cn';

export type TileState =
  | 'hidden' // unrevealed, interactive
  | 'hidden-disabled' // unrevealed, non-interactive (round settled or pending)
  | 'safe' // revealed safe
  | 'mine' // revealed mine — the one that busted
  | 'mine-ghost' // revealed mine on bust — not the trigger
  | 'safe-ghost'; // not clicked but known safe (verifier view)

interface Props {
  index: number;
  state: TileState;
  onClick?: (index: number) => void;
  /** Used to drive the reveal animation order (small stagger). */
  revealStep?: number;
  /** Smaller variant for the verifier modal. */
  compact?: boolean;
}

export function MinesTile({ index, state, onClick, revealStep = 0, compact = false }: Props) {
  const interactive = state === 'hidden' && onClick !== undefined;
  const isRevealed = state === 'safe' || state === 'mine' || state === 'mine-ghost' || state === 'safe-ghost';

  const accent =
    state === 'mine'
      ? 'var(--color-system-red)'
      : state === 'mine-ghost'
        ? 'var(--color-system-red)'
        : state === 'safe' || state === 'safe-ghost'
          ? 'var(--color-system-green)'
          : 'var(--color-accent)';

  const stagger = Math.min(revealStep, 24) * 18;

  return (
    <button
      type="button"
      onClick={interactive ? () => onClick!(index) : undefined}
      disabled={!interactive}
      aria-label={
        state === 'mine' || state === 'mine-ghost'
          ? `Mine tile ${index + 1}`
          : state === 'safe' || state === 'safe-ghost'
            ? `Safe tile ${index + 1}`
            : `Reveal tile ${index + 1}`
      }
      className={cn(
        'group relative flex items-center justify-center overflow-hidden',
        'aspect-square w-full rounded-[--radius-md]',
        'transition-[transform,box-shadow,background-color,border-color] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
        'border',
        isRevealed
          ? 'border-transparent'
          : 'border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)]',
        interactive
          ? 'cursor-pointer hover:-translate-y-0.5 hover:border-[color:var(--color-accent)]/70 hover:bg-[color:var(--color-surface-secondary)] hover:shadow-[0_8px_24px_-12px_var(--color-accent)] active:translate-y-0'
          : 'cursor-default',
        compact ? 'rounded-[--radius-sm]' : '',
      )}
      style={{
        ...(isRevealed
          ? {
              backgroundColor: `color-mix(in srgb, ${accent} 16%, var(--color-surface-tertiary))`,
              boxShadow: `inset 0 0 0 1px ${accent}55, 0 6px 24px -10px ${accent}66`,
              animation: `mines-pop 280ms ease-[cubic-bezier(0.34,1.56,0.64,1)] both`,
              animationDelay: `${stagger}ms`,
            }
          : {}),
        ...(state === 'mine'
          ? { animation: `mines-shake 320ms ease-out both, mines-pop 280ms ease-out both` }
          : {}),
      }}
    >
      {/* Glossy gradient overlay for hidden tiles */}
      {!isRevealed && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-60"
          style={{
            background:
              'radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--color-label-primary) 5%, transparent), transparent 60%)',
          }}
        />
      )}
      {/* Subtle dot for hidden tiles */}
      {!isRevealed && (
        <span
          aria-hidden
          className={cn(
            'h-1.5 w-1.5 rounded-full opacity-30 transition-opacity duration-200',
            interactive && 'group-hover:opacity-70',
          )}
          style={{ backgroundColor: 'var(--color-label-tertiary)' }}
        />
      )}
      {(state === 'safe' || state === 'safe-ghost') && (
        <Gem
          className={cn(
            compact ? 'h-3.5 w-3.5' : 'h-5 w-5 sm:h-6 sm:w-6',
            state === 'safe-ghost' ? 'opacity-40' : '',
          )}
          aria-hidden
          style={{ color: 'var(--color-system-green)' }}
        />
      )}
      {(state === 'mine' || state === 'mine-ghost') && (
        <Bomb
          className={cn(
            compact ? 'h-3.5 w-3.5' : 'h-5 w-5 sm:h-6 sm:w-6',
            state === 'mine-ghost' ? 'opacity-50' : '',
          )}
          aria-hidden
          style={{ color: 'var(--color-system-red)' }}
        />
      )}
    </button>
  );
}
