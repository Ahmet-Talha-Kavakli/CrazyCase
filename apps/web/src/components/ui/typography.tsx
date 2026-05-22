import { createElement, type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@crazycase/ui/lib/cn';

const heading = cva('font-semibold tracking-tight text-[color:var(--color-label-primary)]', {
  variants: {
    level: {
      display: 'text-[40px] sm:text-[56px] leading-[1.1] font-bold',
      'title-1': 'text-[28px] sm:text-[34px] leading-[1.15] font-bold',
      'title-2': 'text-[24px] sm:text-[28px] leading-[1.2]',
      'title-3': 'text-[20px] sm:text-[22px] leading-[1.25]',
      headline: 'text-[17px] leading-[1.3]',
    },
  },
  defaultVariants: { level: 'title-1' },
});

export interface HeadingProps
  extends HTMLAttributes<HTMLHeadingElement>,
    VariantProps<typeof heading> {
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
}

export function Heading({ as = 'h2', level, className, children, ...props }: HeadingProps) {
  return createElement(as, { className: cn(heading({ level }), className), ...props }, children);
}

const text = cva('', {
  variants: {
    variant: {
      body: 'text-[15px] leading-[1.45] text-[color:var(--color-label-primary)]',
      callout: 'text-[14px] leading-[1.4] text-[color:var(--color-label-primary)]',
      subhead: 'text-[13px] leading-[1.4] text-[color:var(--color-label-secondary)]',
      footnote: 'text-[12px] leading-[1.4] text-[color:var(--color-label-secondary)]',
      caption: 'text-[11px] leading-[1.35] text-[color:var(--color-label-tertiary)]',
    },
  },
  defaultVariants: { variant: 'body' },
});

export interface TextProps extends HTMLAttributes<HTMLParagraphElement>, VariantProps<typeof text> {
  as?: 'p' | 'span' | 'div';
}

export function Text({ as = 'p', variant, className, children, ...props }: TextProps) {
  return createElement(as, { className: cn(text({ variant }), className), ...props }, children);
}
