'use client';

import { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, Clock, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useProfileSummary } from '@/lib/profile-derived';
import { useCrashStats } from '@/lib/crash-stats';
import {
  activeDailyQuests,
  activeWeeklyQuests,
  type QuestDefinition,
} from '@/lib/quests';
import { formatCC } from '@/lib/format';
import { cn } from '@crazycase/ui/lib/cn';

export function QuestsView() {
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const summary = useProfileSummary();
  const crashStats = useCrashStats();

  useEffect(() => {
    setMounted(true);
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const dailies = useMemo(() => activeDailyQuests(now), [now]);
  const weeklies = useMemo(() => activeWeeklyQuests(now), [now]);

  const progress = useMemo(
    () => questProgressMap(summary, crashStats),
    [summary, crashStats],
  );

  if (!mounted) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <QuestSection
        icon={<Calendar className="h-4 w-4" aria-hidden />}
        title="Günlük görevler"
        subtitle="Her gün gece yarısı yenilenir"
        quests={dailies}
        progress={progress}
        countdown={msUntilNextDay(now)}
      />
      <QuestSection
        icon={<Clock className="h-4 w-4" aria-hidden />}
        title="Haftalık görevler"
        subtitle="Her Pazartesi 00:00'de yenilenir"
        quests={weeklies}
        progress={progress}
        countdown={msUntilNextMonday(now)}
      />
    </div>
  );
}

function QuestSection({
  icon,
  title,
  subtitle,
  quests,
  progress,
  countdown,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  quests: QuestDefinition[];
  progress: Map<string, number>;
  countdown: number;
}) {
  return (
    <section>
      <div className="mb-4 flex items-end justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-accent)]">
            {icon}
            {title}
          </div>
          <Heading level="title-3" as="h2" className="mt-1">
            {subtitle}
          </Heading>
        </div>
        <CountdownPill ms={countdown} />
      </div>
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {quests.map((q) => (
          <li key={q.id}>
            <QuestCard quest={q} current={progress.get(q.id) ?? 0} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuestCard({ quest, current }: { quest: QuestDefinition; current: number }) {
  const pct = Math.min(100, (current / quest.target) * 100);
  const done = current >= quest.target;
  return (
    <Card variant="solid" padding="lg" radius="lg" className={cn(done && 'border-[color:var(--color-system-green)]/40')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Heading level="headline" as="h3" className="text-[15px]">
            {quest.title}
          </Heading>
          <Text variant="footnote" className="mt-1 leading-relaxed">
            {quest.description}
          </Text>
        </div>
        <Badge size="sm" tone="accent" className="shrink-0">
          <Sparkles className="h-3 w-3" aria-hidden />
          {quest.reward.label}
        </Badge>
      </div>

      <div className="mt-4 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          <span>{done ? 'Tamamlandı' : 'İlerleme'}</span>
          <span className="font-mono tabular-nums">
            {current.toLocaleString('tr-TR')} / {quest.target.toLocaleString('tr-TR')}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[color:var(--color-surface-tertiary)]">
          <div
            className={cn(
              'h-full rounded-full transition-[width] duration-300',
              done ? 'bg-[color:var(--color-system-green)]' : 'bg-[color:var(--color-accent)]',
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {done && (
        <div className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-[color:var(--color-system-green)]">
          <Check className="h-3.5 w-3.5" aria-hidden />
          Hedef tamamlandı — V2'de otomatik ödül teslim.
        </div>
      )}
    </Card>
  );
}

function CountdownPill({ ms }: { ms: number }) {
  if (ms <= 0) return null;
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  return (
    <Badge size="sm" tone="neutral" className="tabular-nums">
      <Clock className="h-3 w-3" aria-hidden />
      {hours}sa {minutes}dk
    </Badge>
  );
}

function msUntilNextDay(now: Date): number {
  const tomorrow = new Date(now);
  tomorrow.setHours(24, 0, 0, 0);
  return tomorrow.getTime() - now.getTime();
}

function msUntilNextMonday(now: Date): number {
  const next = new Date(now);
  const daysAhead = (8 - next.getDay()) % 7 || 7;
  next.setDate(next.getDate() + daysAhead);
  next.setHours(0, 0, 0, 0);
  return next.getTime() - now.getTime();
}

interface ProfileSummaryShape {
  totalRounds: number;
  totalWageredCC: bigint;
  biggestWinCC: bigint;
  byGame: {
    'case-opening': { rounds: number };
    crash: { rounds: number };
  };
}

interface CrashStatsShape {
  rounds: { multiplier: number; busted: boolean }[];
  biggestMultiplier: number;
}

function questProgressMap(summary: ProfileSummaryShape, crash: CrashStatsShape): Map<string, number> {
  const out = new Map<string, number>();
  // Today's rough proxies: we use lifetime stats since we don't yet have a
  // daily-snapshot store. V2 will snapshot at midnight.
  out.set('play-3-rounds', summary.totalRounds);
  out.set('play-10-rounds', summary.totalRounds);

  const crashWins = crash.rounds.filter((r) => !r.busted).length;
  out.set('win-3-crash', crashWins);

  const has2x = crash.rounds.some((r) => !r.busted && r.multiplier >= 2);
  out.set('win-2x-multiplier', has2x ? 1 : 0);

  out.set('win-5x-multiplier', crash.biggestMultiplier >= 5 ? 1 : 0);

  out.set('wager-10k', Number(summary.totalWageredCC));

  out.set('open-case', summary.byGame['case-opening'].rounds);
  out.set('mines-cashout', 0); // V2: separate mines stats hook
  out.set('roulette-win', 0); // V2: roulette personal stats

  out.set('big-win-1000', Number(summary.biggestWinCC));

  return out;
}
