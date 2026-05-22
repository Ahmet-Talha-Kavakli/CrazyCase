import type { ReactNode } from 'react';
import { Heading, Text } from '@/components/ui/typography';
import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  title: string;
  eyebrow?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, eyebrow, description, actions, className }: Props) {
  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-6 pb-2', className)}>
      <div className="min-w-0 space-y-2">
        {eyebrow !== undefined && <div className="flex items-center gap-2">{eyebrow}</div>}
        <Heading level="title-1" as="h1">
          {title}
        </Heading>
        {description !== undefined && (
          <Text className="max-w-2xl text-[color:var(--color-label-secondary)]">{description}</Text>
        )}
      </div>
      {actions !== undefined && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
