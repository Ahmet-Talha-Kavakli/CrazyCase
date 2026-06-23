'use client';

import { useState } from 'react';
import { Calendar, Check, Edit2, X } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Heading, Text } from '@/components/ui/typography';
import { Button } from '@/components/ui/button';
import { useProfile } from '@/lib/profile';
import { formatUsd } from '@/lib/format';

interface Props {
  totalWageredCC: bigint;
  netCC: bigint;
  biggestWinCC: bigint;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
}

export function ProfileHero({ totalWageredCC, netCC, biggestWinCC, level, xpIntoLevel, xpForNextLevel }: Props) {
  const playerId = useProfile((s) => s.playerId);
  const username = useProfile((s) => s.username);
  const joinedAt = useProfile((s) => s.joinedAt);
  const setUsername = useProfile((s) => s.setUsername);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(username);

  const xpPct = Math.max(0, Math.min(100, (xpIntoLevel / xpForNextLevel) * 100));

  return (
    <Card variant="glass" padding="lg" radius="xl">
      <div className="flex flex-col items-start gap-6 md:flex-row md:items-center">
        <Avatar seed={playerId} name={username} size={88} ring="accent" />

        <div className="min-w-0 flex-1 space-y-3">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setUsername(draft);
                setEditing(false);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={24}
                autoFocus
                className="min-w-0 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-3 py-2 text-[24px] font-bold tracking-tight text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
              />
              <Button type="submit" size="sm" leftIcon={<Check className="h-4 w-4" aria-hidden />}>
                Kaydet
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDraft(username);
                  setEditing(false);
                }}
                leftIcon={<X className="h-4 w-4" aria-hidden />}
              >
                Vazgeç
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Heading level="title-1" as="h1">
                {username}
              </Heading>
              <Badge size="sm" tone="accent">
                Seviye {level}
              </Badge>
              <button
                type="button"
                onClick={() => {
                  setDraft(username);
                  setEditing(true);
                }}
                className="text-[color:var(--color-label-tertiary)] transition hover:text-[color:var(--color-label-secondary)]"
                title="Kullanıcı adını değiştir"
                aria-label="Kullanıcı adını değiştir"
              >
                <Edit2 className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )}

          <Text variant="footnote" className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" aria-hidden />
            Üyelik:{' '}
            <span className="font-medium text-[color:var(--color-label-secondary)]">
              {joinedAt > 0 ? new Date(joinedAt).toLocaleDateString('tr-TR') : '—'}
            </span>
          </Text>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
              <span>Sonraki seviyeye</span>
              <span className="font-mono">
                {xpIntoLevel.toLocaleString('tr-TR')} / {xpForNextLevel.toLocaleString('tr-TR')} XP
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--color-surface-tertiary)]">
              <div
                className="h-full rounded-full bg-[color:var(--color-accent)] transition-[width] duration-300"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid w-full grid-cols-3 gap-3 md:w-auto md:min-w-[320px]">
          <SummaryStat label="Toplam bahis" value={formatUsd(totalWageredCC)} />
          <SummaryStat
            label="Net P/L"
            value={`${netCC >= 0n ? '+' : ''}${formatUsd(netCC)}`}
            accent={netCC >= 0n ? 'green' : 'red'}
          />
          <SummaryStat label="En büyük kazanç" value={biggestWinCC > 0n ? `+${formatUsd(biggestWinCC)}` : '—'} />
        </div>
      </div>
    </Card>
  );
}

function SummaryStat({ label, value, accent }: { label: string; value: string; accent?: 'green' | 'red' }) {
  const accentClass =
    accent === 'green'
      ? 'text-[color:var(--color-system-green)]'
      : accent === 'red'
        ? 'text-[color:var(--color-system-red)]'
        : 'text-[color:var(--color-label-primary)]';
  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div className={`mt-1 text-[14px] font-semibold tabular-nums ${accentClass}`}>{value}</div>
    </div>
  );
}
