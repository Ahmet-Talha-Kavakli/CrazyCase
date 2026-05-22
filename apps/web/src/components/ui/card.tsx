import { forwardRef, type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crazycase/ui/lib/cn';

const card = cva('relative overflow-hidden', {
  variants: {
    variant: {
      solid: 'bg-[color:var(--color-surface-secondary)] border border-[color:var(--color-separator)]',
      tertiary: 'bg-[color:var(--color-surface-tertiary)] border border-[color:var(--color-separator)]',
      glass:
        'bg-[color:var(--color-surface-elevated)] backdrop-blur-xl backdrop-saturate-150 border border-[color:var(--color-separator)]',
      outlined: 'border border-[color:var(--color-separator)]',
      flat: '',
    },
    padding: {
      none: 'p-0',
      sm: 'p-3',
      md: 'p-4',
      lg: 'p-6',
      xl: 'p-8',
    },
    radius: {
      sm: 'rounded-[--radius-sm]',
      md: 'rounded-[--radius-md]',
      lg: 'rounded-[--radius-lg]',
      xl: 'rounded-[--radius-xl]',
    },
    interactive: {
      true: 'transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] hover:-translate-y-0.5 hover:border-[color:var(--color-accent)] hover:shadow-[var(--shadow-md)]',
      false: '',
    },
  },
  defaultVariants: {
    variant: 'solid',
    padding: 'md',
    radius: 'lg',
    interactive: false,
  },
});

export interface CardProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof card> {}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, padding, radius, interactive, ...props }, ref) => (
    <div ref={ref} className={cn(card({ variant, padding, radius, interactive }), className)} {...props} />
  ),
);
Card.displayName = 'Card';
