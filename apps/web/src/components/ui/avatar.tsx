import { cn } from '@crazycase/ui/lib/cn';

interface Props {
  seed: string;
  name: string;
  size?: number;
  className?: string;
  ring?: 'none' | 'accent' | 'success';
}

/**
 * Deterministic avatar — same seed always renders the same hue. Falls back to
 * initials. Production sites embed Steam profile pics here; we use this until
 * the Steam connect flow lands.
 */
export function Avatar({ seed, name, size = 32, className, ring = 'none' }: Props) {
  const hue = hashHue(seed);
  const initials = computeInitials(name);
  const ringColor =
    ring === 'accent'
      ? 'var(--color-accent)'
      : ring === 'success'
        ? 'var(--color-system-green)'
        : 'transparent';
  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold uppercase tracking-tight text-white',
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
        background: `linear-gradient(135deg, hsl(${hue} 65% 38%), hsl(${(hue + 30) % 360} 70% 50%))`,
        boxShadow: ring === 'none' ? undefined : `0 0 0 2px ${ringColor}`,
      }}
      aria-label={name}
    >
      {initials}
    </div>
  );
}

function hashHue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffffff;
  return h % 360;
}

function computeInitials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s_-]+/)
    .filter((p) => /[a-zA-Z0-9]/.test(p));
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0]!.match(/[a-zA-Z0-9]/g)?.slice(0, 2).join('') ?? '?').toUpperCase();
  return ((parts[0]![0] ?? '') + (parts[1]![0] ?? '')).toUpperCase();
}
