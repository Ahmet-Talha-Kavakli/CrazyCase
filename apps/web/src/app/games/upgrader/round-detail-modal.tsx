'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCC } from '@/lib/format';
import type { UpgraderRoundStat } from '@/lib/upgrader-stats';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: UpgraderRoundStat | null;
}

export function RoundDetailModal({ open, onOpenChange, round }: Props) {
  if (round === null) return null;

  const sourceCC = BigInt(round.sourcePriceCC);
  const targetCC = BigInt(round.targetPriceCC);
  const delta = round.won ? targetCC - sourceCC : -sourceCC;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <Badge
            size="sm"
            color={round.won ? '#22c55e' : '#ef4444'}
            className="self-start"
          >
            {round.won
              ? `Başarılı · ${round.multiplier.toFixed(2)}×`
              : `Başarısız · ${(round.probability * 100).toFixed(1)}% şans`}
          </Badge>
          <DialogTitle>Yükseltme detayı</DialogTitle>
          <DialogDescription>
            Aynı (server seed hash, client seed, nonce) ile dönüş sonucunu doğrula.
            Server seed bir sonraki round&apos;da serbest bırakılır ya da oturum
            kapandığında yayınlanır.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <FieldRow label="Kaynak" value={round.sourceSkinName} />
            <FieldRow label="Hedef" value={round.targetSkinName} />
            <FieldRow label="Kaynak fiyatı" value={`${formatCC(sourceCC)} CC`} />
            <FieldRow label="Hedef fiyatı" value={`${formatCC(targetCC)} CC`} />
            <FieldRow
              label="Şans"
              value={`${(round.probability * 100).toFixed(2)}%`}
              accentClass="text-[color:var(--color-system-green)]"
            />
            <FieldRow label="Çarpan" value={`${round.multiplier.toFixed(2)}×`} />
            <FieldRow
              label="Roll"
              value={round.rollValue.toFixed(6)}
              accentClass={
                round.won
                  ? 'text-[color:var(--color-system-green)]'
                  : 'text-[color:var(--color-system-red)]'
              }
            />
            <FieldRow
              label="Net"
              value={`${delta >= 0n ? '+' : ''}${formatCC(delta)} CC`}
              accentClass={
                delta >= 0n
                  ? 'text-[color:var(--color-system-green)]'
                  : 'text-[color:var(--color-system-red)]'
              }
            />
          </div>

          <PFField label="Server seed hash" value={round.serverSeedHash} mono copyable />
          <PFField label="Client seed" value={round.clientSeed} mono copyable />
          <PFField label="Nonce" value={String(round.nonce)} />
          <PFField label="HMAC (rngRaw)" value={round.rngRaw} mono copyable />

          <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3 text-[11px] text-[color:var(--color-label-secondary)]">
            <span className="text-[color:var(--color-label-tertiary)]">Roll formülü:</span>{' '}
            <code className="font-mono">
              parseInt(rngRaw.slice(0,8), 16) / 2³² = {round.rollValue.toFixed(8)}
            </code>{' '}
            · <span className="text-[color:var(--color-label-tertiary)]">Kazandı?</span>{' '}
            <code className="font-mono">
              {round.rollValue.toFixed(4)} {'<'} {round.probability.toFixed(4)} ={' '}
              {round.won ? 'true' : 'false'}
            </code>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PFField({
  label,
  value,
  mono,
  copyable,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copyable?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const onCopy = () => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-3 py-2">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
        {copyable === true && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onCopy}
            aria-label="Kopyala"
            className="-mr-2"
          >
            <Copy className="h-3 w-3" aria-hidden />
            {copied ? 'Kopyalandı' : 'Kopyala'}
          </Button>
        )}
      </div>
      <div
        className={`mt-1 text-[12px] text-[color:var(--color-label-primary)] ${
          mono === true ? 'break-all font-mono' : ''
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function FieldRow({
  label,
  value,
  accentClass,
}: {
  label: string;
  value: string;
  accentClass?: string;
}) {
  return (
    <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-tertiary)] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        {label}
      </div>
      <div
        className={`mt-0.5 truncate text-[14px] font-semibold tabular-nums ${
          accentClass ?? 'text-[color:var(--color-label-primary)]'
        }`}
      >
        {value}
      </div>
    </div>
  );
}
