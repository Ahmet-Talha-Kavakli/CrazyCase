'use client';

import { Lock, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { cn } from '@crazycase/ui/lib/cn';
import type { Achievement } from '@/lib/profile-derived';

interface Props {
  achievements: Achievement[];
}

const RARITY_COLOR: Record<Achievement['rarity'], string> = {
  common: '#8e8e93',
  uncommon: '#34c759',
  rare: '#0a84ff',
  epic: '#af52de',
  legendary: '#ffcc00',
};

export function AchievementGrid({ achievements }: Props) {
  const earned = achievements.filter((a) => a.earned).length;
  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between">
        <Heading level="title-3" as="h2">
          Başarımlar
        </Heading>
        <Text variant="caption" as="span" className="uppercase tracking-wider">
          {earned} / {achievements.length}
        </Text>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {achievements.map((achievement) => (
          <AchievementTile key={achievement.id} achievement={achievement} />
        ))}
      </ul>
    </section>
  );
}

function AchievementTile({ achievement }: { achievement: Achievement }) {
  const color = RARITY_COLOR[achievement.rarity];
  const earned = achievement.earned;
  const pct =
    achievement.progress !== undefined && achievement.target !== undefined
      ? Math.min(100, (achievement.progress / achievement.target) * 100)
      : earned
        ? 100
        : 0;

  return (
    <Card
      variant="solid"
      padding="md"
      radius="md"
      className={cn(
        'relative overflow-hidden transition',
        !earned && 'opacity-65',
      )}
      style={{
        borderColor: earned ? `${color}66` : undefined,
        boxShadow: earned ? `0 0 0 1px ${color}33, 0 8px 24px ${color}1a` : undefined,
      }}
    >
      <div className="flex items-center justify-between">
        <div
          className="flex h-9 w-9 items-center justify-center rounded-[--radius-md]"
          style={{ background: `${color}1f`, color }}
        >
          {earned ? <Trophy className="h-4 w-4" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
        </div>
        <Badge size="xs" color={color}>
          {achievement.rarity}
        </Badge>
      </div>
      <Heading level="headline" as="h3" className="mt-3 text-[14px]">
        {achievement.name}
      </Heading>
      <Text variant="caption" className="mt-1 line-clamp-2 leading-snug">
        {achievement.description}
      </Text>
      {!earned && achievement.target !== undefined && (
        <div className="mt-3 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-medium tabular-nums text-[color:var(--color-label-tertiary)]">
            <span>{achievement.progress}</span>
            <span>{achievement.target}</span>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-[color:var(--color-surface-tertiary)]">
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
          </div>
        </div>
      )}
    </Card>
  );
}
