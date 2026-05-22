'use client';

import { useEffect, useState } from 'react';
import { Box, Clock, Gift, Sparkles, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { useRewards, REWARDS_CONFIG } from '@/lib/rewards-store';
import { useWallet } from '@/lib/store';
import { formatCC } from '@/lib/format';

export function RewardsView() {
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(Date.now());
  const credit = useWallet((s) => s.credit);
  const claimHourly = useRewards((s) => s.claimHourly);
  const lastHourly = useRewards((s) => s.lastHourlyClaimedAt);
  const lifetime = useRewards((s) => s.lifetimeRewardCC);

  useEffect(() => {
    setMounted(true);
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const hourlyMsLeft = Math.max(0, REWARDS_CONFIG.hourlyIntervalMs - (now - lastHourly));
  const hourlyReady = mounted && hourlyMsLeft === 0;

  const onClaimHourly = () => {
    const amount = claimHourly();
    if (amount === null) {
      toast.error('Saatlik ödül henüz hazır değil.');
      return;
    }
    credit(amount);
    toast.success('Saatlik ödül alındı', { description: `+${formatCC(amount)} CC` });
  };

  return (
    <div className="space-y-6">
      <Card variant="glass" padding="lg" radius="xl">
        <div className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-[--radius-md] bg-[color:var(--color-accent)]/15 text-[color:var(--color-accent)]">
              <Gift className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <Heading level="title-2" as="h2">
                Toplam ödül
              </Heading>
              <Text variant="footnote">CC olarak şu ana kadar toplanan</Text>
            </div>
          </div>
          <div className="ml-auto text-right">
            <div className="text-[32px] font-bold tabular-nums text-[color:var(--color-label-primary)]">
              {mounted ? formatCC(BigInt(lifetime)) : '—'}
              <span className="ml-2 text-[14px] font-medium text-[color:var(--color-label-tertiary)]">CC</span>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <RewardCard
          icon={<Clock className="h-5 w-5" aria-hidden />}
          color="var(--color-system-green)"
          title="Saatlik ödül"
          subtitle={`Her saat ${formatCC(REWARDS_CONFIG.hourlyRewardCC)} CC ücretsiz.`}
          status={hourlyReady ? 'Hazır' : `${Math.ceil(hourlyMsLeft / 1000)}s kaldı`}
          ready={hourlyReady}
          onClaim={onClaimHourly}
        />
        <RewardCard
          icon={<Box className="h-5 w-5" aria-hidden />}
          color="var(--color-accent)"
          title="Günlük free case"
          subtitle="24 saatte bir bir kasa hediye. V2'de kasa açma akışıyla bağlanacak."
          status="Yakında"
          ready={false}
          locked
        />
        <RewardCard
          icon={<Star className="h-5 w-5" aria-hidden />}
          color="var(--color-system-yellow)"
          title="Rakeback"
          subtitle="VIP tier'ına göre haftalık kayıplarının %5-15'i otomatik iade."
          status="VIP gerekli"
          ready={false}
          locked
        />
        <RewardCard
          icon={<Sparkles className="h-5 w-5" aria-hidden />}
          color="var(--color-system-purple)"
          title="Affiliate iadesi"
          subtitle="Davet ettiğin oyuncuların bahsinin %5'i — V2'de affiliate panelinde açılacak."
          status="Yakında"
          ready={false}
          locked
        />
      </div>

      <Card variant="outlined" padding="lg" radius="lg" className="border-dashed">
        <Heading level="headline" as="h3" className="text-[15px]">
          Nasıl çalışır
        </Heading>
        <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-[color:var(--color-label-secondary)]">
          <li>· Saatlik free CC <Badge size="xs" tone="accent">aktif</Badge> — talep ettiğin an bakiyenize yazılır.</li>
          <li>· Günlük free case <Badge size="xs" tone="neutral">yakında</Badge> — V2'de Case Opening akışıyla otomatik bağlanacak.</li>
          <li>· Rakeback — VIP tier ilerledikçe %5-15 aralığında otomatik haftalık iade.</li>
          <li>· Affiliate — kendi davet linkin ile getirdiğin her oyuncunun bahsinin %5'i.</li>
        </ul>
      </Card>
    </div>
  );
}

function RewardCard({
  icon,
  color,
  title,
  subtitle,
  status,
  ready,
  locked,
  onClaim,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  subtitle: string;
  status: string;
  ready: boolean;
  locked?: boolean;
  onClaim?: () => void;
}) {
  return (
    <Card variant="solid" padding="lg" radius="lg" className={locked === true ? 'opacity-65' : undefined}>
      <div className="flex items-start gap-3">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[--radius-md]"
          style={{ background: `${color}1a`, color }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <Heading level="headline" as="h3" className="text-[15px]">
            {title}
          </Heading>
          <Text variant="footnote" className="mt-1 leading-relaxed">
            {subtitle}
          </Text>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <Badge size="sm" color={ready ? '#34c759' : undefined} tone={ready ? undefined : 'neutral'}>
          {status}
        </Badge>
        {locked !== true && (
          <Button size="sm" disabled={!ready} onClick={onClaim}>
            {ready ? 'Talep et' : 'Bekle'}
          </Button>
        )}
      </div>
    </Card>
  );
}
