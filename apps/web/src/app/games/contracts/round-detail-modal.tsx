'use client';

import { useState } from 'react';
import { Copy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RarityBadge } from '@/components/skin';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';
import type { ContractsRoundStat } from '@/lib/contracts-stats';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: ContractsRoundStat | null;
}

export function RoundDetailModal({ open, onOpenChange, round }: Props) {
  if (round === null) return null;

  const input = BigInt(round.inputValueCC);
  const output = BigInt(round.outputValueCC);
  const delta = output - input;
  const targetColor = rarityColor(round.targetRarity);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <Badge
            size="sm"
            color={round.profitable ? '#34c759' : '#ff3b30'}
            className="self-start"
          >
            {round.profitable ? 'Karlı' : 'Zararda'} · {rarityLabel(round.sourceRarity)} →{' '}
            {rarityLabel(round.targetRarity)}
          </Badge>
          <DialogTitle>Sözleşme detayı</DialogTitle>
          <DialogDescription>
            10 kaynak skini bir üst tier&apos;a yükselttin. Sonuç (server seed, client seed,
            nonce) tuple&apos;ı ile doğrulanabilir.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div
            className="flex items-center gap-3 rounded-[--radius-md] border bg-[color:var(--color-surface-tertiary)] p-3"
            style={{ borderColor: targetColor }}
          >
            {round.wonSkinImageUrl !== '' && (
              <img
                src={round.wonSkinImageUrl}
                alt={round.wonSkinName}
                className="h-14 w-14 object-contain"
                style={{ filter: `drop-shadow(0 4px 12px ${targetColor}55)` }}
              />
            )}
            <div className="min-w-0 flex-1">
              <RarityBadge rarity={round.targetRarity} size="xs" />
              <div className="mt-1 truncate text-[14px] font-semibold text-[color:var(--color-label-primary)]">
                {round.wonSkinName}
              </div>
              <div className="text-[11px] tabular-nums text-[color:var(--color-label-tertiary)]">
                {formatCC(output)} CC · {ccToUsd(output)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <FieldRow label="Girdi" value={`${formatCC(input)} CC`} />
            <FieldRow label="Çıktı" value={`${formatCC(output)} CC`} />
            <FieldRow
              label="Delta"
              value={`${delta >= 0n ? '+' : ''}${formatCC(delta)} CC`}
              accentClass={
                delta >= 0n
                  ? 'text-[color:var(--color-system-green)]'
                  : 'text-[color:var(--color-system-red)]'
              }
            />
          </div>

          <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
              Girdi özeti
            </div>
            <div className="mt-1 text-[12px] text-[color:var(--color-label-primary)]">
              {round.sourceSummary.length > 0
                ? round.sourceSummary.slice(0, 3).join(' · ')
                : '—'}
              {round.sourceSummary.length > 3 ? ` · +${round.sourceSummary.length - 3} daha` : ''}
            </div>
          </div>

          <PFField label="Server seed hash" value={round.serverSeedHash} mono copyable />
          <PFField label="Client seed" value={round.clientSeed} mono copyable />
          <PFField label="Nonce" value={String(round.nonce)} />
          <PFField label="RNG (HMAC-SHA256)" value={round.rngRaw} mono copyable />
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
        className={`mt-0.5 text-[14px] font-semibold tabular-nums ${
          accentClass ?? 'text-[color:var(--color-label-primary)]'
        }`}
      >
        {value}
      </div>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _unused_text_import = Text; // keep import alive in case future fields reuse Text
