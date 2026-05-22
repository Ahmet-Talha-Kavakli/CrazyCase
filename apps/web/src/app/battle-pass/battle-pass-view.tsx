'use client';

import { useEffect, useMemo, useState } from 'react';
import { Award, Box, Check, Crown, Gift, Lock, Sparkles, TrendingUp, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useWallet } from '@/lib/store';
import { useBattlePass, BATTLE_PASS_TIERS, BATTLE_PASS_SEASON, levelFromXp } from '@/lib/battle-pass';
import { useProfileSummary } from '@/lib/profile-derived';
import { formatCC } from '@/lib/format';
import { cn } from '@crazycase/ui/lib/cn';
import type { BattlePassReward, BattlePassTier } from '@/lib/battle-pass';

const REWARD_ICON = {
  cc: Gift,
  case: Box,
  skin: Award,
  badge: Crown,
  'multiplier-boost': Zap,
} as const;

export function BattlePassView() {
  const [mounted, setMounted] = useState(false);
  const summary = useProfileSummary();
  const claimedTiers = useBattlePass((s) => s.claimedTiers);
  const claimTier = useBattlePass((s) => s.claimTier);
  const credit = useWallet((s) => s.credit);

  useEffect(() => {
    setMounted(true);
  }, []);

  const totalXp = mounted ? Number(summary.totalWageredCC) : 0;
  const { level, intoLevel, toNext } = levelFromXp(totalXp);
  const xpPct = Math.min(100, (intoLevel / toNext) * 100);
  const claimedSet = useMemo(() => new Set(claimedTiers), [claimedTiers]);

  const onClaim = (t: BattlePassTier) => {
    if (level < t.level) {
      toast.error(`Bu tier henüz açılmadı — tier ${t.level} için ${formatCC(BigInt(t.xpRequired))} XP gerekli.`);
      return;
    }
    if (claimedSet.has(t.level)) {
      toast.error('Bu tier zaten talep edildi.');
      return;
    }
    if (t.freeReward === null) {
      toast.error('Bu tier sadece premium — V2\'de açılacak.');
      return;
    }
    const ok = claimTier(t.level, t.freeReward);
    if (!ok) return;
    if (t.freeReward.kind === 'cc' && t.freeReward.amount !== undefined) {
      credit(BigInt(t.freeReward.amount));
      toast.success(`Tier ${t.level} ödülü alındı`, { description: t.freeReward.label });
    } else {
      toast.success(`Tier ${t.level} ödülü alındı`, { description: t.freeReward.label });
    }
  };

  return (
    <div className="space-y-6">
      <Card variant="glass" padding="lg" radius="xl">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <Badge size="sm" tone="accent" className="mb-3">
              <Sparkles className="h-3 w-3" aria-hidden />
              {BATTLE_PASS_SEASON.startsAt} → {BATTLE_PASS_SEASON.endsAt}
            </Badge>
            <Heading level="title-1" as="h2">
              {BATTLE_PASS_SEASON.name}
            </Heading>
            <Text className="mt-2 max-w-2xl">
              Her bahsin = 1 XP. 30 tier'da CC + free case + skin + multiplier boost + rozet ödülleri.
              Premium track V2'de açılacak.
            </Text>

            <div className="mt-5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                <span>Tier {level} ilerleme</span>
                <span className="font-mono">
                  {mounted ? `${intoLevel.toLocaleString('tr-TR')} / ${toNext.toLocaleString('tr-TR')} XP` : '— / —'}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[color:var(--color-surface-tertiary)]">
                <div
                  className="h-full rounded-full bg-[color:var(--color-accent)] transition-[width] duration-300"
                  style={{ width: `${mounted ? xpPct : 0}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:min-w-[260px]">
            <StatPanel label="Seviye" value={mounted ? `${level} / 30` : '—'} accent />
            <StatPanel label="Talep edildi" value={mounted ? `${claimedTiers.length} / 30` : '—'} />
          </div>
        </div>
      </Card>

      {!mounted ? (
        <Skeleton className="h-80 w-full" />
      ) : (
        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <Heading level="title-3" as="h2">
              Tier ladder
            </Heading>
            <div className="hidden gap-3 text-[11px] sm:flex">
              <LegendDot color="var(--color-system-green)" label="Talep edilebilir" />
              <LegendDot color="var(--color-accent)" label="Kilitli (XP)" />
              <LegendDot color="var(--color-label-tertiary)" label="Talep edildi" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {BATTLE_PASS_TIERS.map((t) => (
              <TierCard
                key={t.level}
                tier={t}
                playerLevel={level}
                claimed={claimedSet.has(t.level)}
                onClaim={onClaim}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function TierCard({
  tier,
  playerLevel,
  claimed,
  onClaim,
}: {
  tier: BattlePassTier;
  playerLevel: number;
  claimed: boolean;
  onClaim: (t: BattlePassTier) => void;
}) {
  const unlocked = playerLevel >= tier.level;
  const canClaim = unlocked && !claimed && tier.freeReward !== null;
  const statusColor = claimed
    ? 'var(--color-label-tertiary)'
    : canClaim
      ? 'var(--color-system-green)'
      : 'var(--color-accent)';

  return (
    <Card
      variant="solid"
      padding="md"
      radius="md"
      className={cn('relative h-full', !unlocked && 'opacity-65')}
    >
      <div className="flex items-center justify-between">
        <Badge size="xs" color={statusColor}>
          Tier {tier.level}
        </Badge>
        <Text variant="caption" as="span" className="font-mono tabular-nums">
          {tier.xpRequired.toLocaleString('tr-TR')} XP
        </Text>
      </div>

      <div className="mt-3 space-y-2">
        <RewardRow track="free" reward={tier.freeReward} />
        <RewardRow track="premium" reward={tier.premiumReward} />
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[color:var(--color-separator)] pt-3">
        {claimed ? (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[color:var(--color-system-green)]">
            <Check className="h-3.5 w-3.5" aria-hidden />
            Alındı
          </span>
        ) : !unlocked ? (
          <span className="inline-flex items-center gap-1 text-[12px] text-[color:var(--color-label-tertiary)]">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Kilitli
          </span>
        ) : tier.freeReward === null ? (
          <span className="text-[12px] text-[color:var(--color-label-tertiary)]">Premium only</span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[color:var(--color-system-green)]">
            <TrendingUp className="h-3.5 w-3.5" aria-hidden />
            Hazır
          </span>
        )}

        <Button
          size="sm"
          variant={canClaim ? 'primary' : 'secondary'}
          disabled={!canClaim}
          onClick={() => onClaim(tier)}
        >
          {claimed ? 'Alındı' : canClaim ? 'Talep et' : tier.freeReward === null ? 'Premium' : 'Kilitli'}
        </Button>
      </div>
    </Card>
  );
}

function RewardRow({ track, reward }: { track: 'free' | 'premium'; reward: BattlePassReward | null }) {
  if (reward === null) {
    return (
      <div className="flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5 opacity-60">
        <span className="w-12 shrink-0 text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
          Free
        </span>
        <Text variant="caption" as="span" className="text-[color:var(--color-label-tertiary)]">
          —
        </Text>
      </div>
    );
  }
  const Icon = REWARD_ICON[reward.kind];
  const isPremium = track === 'premium';
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-2 py-1.5',
        isPremium && 'border border-[color:var(--color-accent)]/30 bg-[color:var(--color-accent)]/8',
      )}
    >
      <span className="w-12 shrink-0 text-[9px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {isPremium ? 'Premium' : 'Free'}
      </span>
      <Icon className="h-3.5 w-3.5 shrink-0 text-[color:var(--color-accent)]" aria-hidden />
      <Text variant="caption" as="span" className="truncate text-[color:var(--color-label-primary)]">
        {reward.label}
      </Text>
    </div>
  );
}

function StatPanel({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2.5 text-center">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 text-[18px] font-semibold tabular-nums',
          accent === true ? 'text-[color:var(--color-accent)]' : 'text-[color:var(--color-label-primary)]',
        )}
      >
        {value}
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-[color:var(--color-label-tertiary)]">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
