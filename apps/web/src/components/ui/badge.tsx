import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crazycase/ui/lib/cn';

const badge = cva(
  'inline-flex items-center gap-1 whitespace-nowrap font-semibold uppercase tracking-wider',
  {
    variants: {
      size: {
        xs: 'h-4 rounded-full px-1.5 text-[9px]',
        sm: 'h-5 rounded-full px-2 text-[10px]',
        md: 'h-6 rounded-full px-2.5 text-[11px]',
      },
      tone: {
        accent: 'bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]',
        neutral:
          'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-secondary)] border border-[color:var(--color-separator)]',
      },
    },
    defaultVariants: { size: 'sm', tone: 'neutral' },
  },
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badge> {
  /** Custom solid/foreground colour pair — overrides `tone`. */
  color?: string;
}

export function Badge({ className, size, tone, color, style, children, ...props }: BadgeProps) {
  const overrideStyle =
    color !== undefined
      ? { ...style, backgroundColor: `${color}22`, color, ...(color !== '' ? { borderColor: `${color}55` } : {}) }
      : style;
  return (
    <span
      className={cn(badge({ size, tone }), color !== undefined ? 'border' : undefined, className)}
      style={overrideStyle}
      {...props}
    >
      {children}
    </span>
  );
}
