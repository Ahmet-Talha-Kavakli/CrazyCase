import type { HTMLAttributes } from 'react';
import { cn } from '@crazycase/ui/lib/cn';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'animate-pulse rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)]',
        className,
      )}
      {...props}
    />
  );
}
