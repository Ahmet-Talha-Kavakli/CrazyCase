'use client';

import { Toaster as Sonner } from 'sonner';

export function Toaster() {
  return (
    <Sonner
      position="top-right"
      richColors={false}
      duration={4500}
      closeButton={false}
      toastOptions={{
        unstyled: false,
        classNames: {
          toast:
            '!bg-[color:var(--color-surface-elevated)] !backdrop-blur-xl !border !border-[color:var(--color-separator)] !text-[color:var(--color-label-primary)] !shadow-[var(--shadow-lg)] !rounded-[--radius-md] !font-medium',
          description: '!text-[color:var(--color-label-secondary)]',
          title: '!text-[color:var(--color-label-primary)] !font-semibold',
        },
      }}
    />
  );
}
