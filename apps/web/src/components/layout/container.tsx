import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crazycase/ui/lib/cn';

const container = cva('mx-auto w-full px-4 sm:px-6 lg:px-8', {
  variants: {
    width: {
      narrow: 'max-w-4xl',
      base: 'max-w-6xl',
      wide: 'max-w-7xl',
      full: 'max-w-none',
    },
  },
  defaultVariants: { width: 'wide' },
});

export interface ContainerProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof container> {}

export function Container({ className, width, ...props }: ContainerProps) {
  return <div className={cn(container({ width }), className)} {...props} />;
}
