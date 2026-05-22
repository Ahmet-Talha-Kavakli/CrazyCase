'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crazycase/ui/lib/cn';
import { Loader2 } from 'lucide-react';

const button = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium',
    'transition-[background-color,color,border-color,box-shadow,transform]',
    'duration-150 ease-[cubic-bezier(0.4,0,0.2,1)]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
    'focus-visible:ring-[color:var(--color-accent)]',
    'focus-visible:ring-offset-[color:var(--color-surface-primary)]',
    'disabled:pointer-events-none disabled:opacity-40',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: [
          'bg-[color:var(--color-accent)] text-white',
          'hover:bg-[color:var(--color-accent-hover)] active:bg-[color:var(--color-accent-pressed)]',
          'shadow-[var(--shadow-sm)]',
        ].join(' '),
        secondary: [
          'border border-[color:var(--color-separator)]',
          'bg-[color:var(--color-surface-tertiary)] text-[color:var(--color-label-primary)]',
          'hover:bg-[color:var(--color-surface-secondary)]',
        ].join(' '),
        ghost: [
          'text-[color:var(--color-label-primary)]',
          'hover:bg-[color:var(--color-surface-secondary)]',
        ].join(' '),
        danger: [
          'bg-[color:var(--color-system-red)] text-white',
          'hover:opacity-90 shadow-[var(--shadow-sm)]',
        ].join(' '),
      },
      size: {
        sm: 'h-8 rounded-[--radius-sm] px-3 text-[13px]',
        md: 'h-10 rounded-[--radius-sm] px-4 text-[14px]',
        lg: 'h-12 rounded-[--radius-md] px-6 text-[15px]',
        xl: 'h-14 rounded-[--radius-md] px-8 text-[17px] font-semibold',
      },
      fullWidth: { true: 'w-full', false: '' },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      fullWidth: false,
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof button> {
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, fullWidth, loading, leftIcon, rightIcon, children, disabled, ...props },
    ref,
  ) => (
    <button
      ref={ref}
      className={cn(button({ variant, size, fullWidth }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  ),
);
Button.displayName = 'Button';
