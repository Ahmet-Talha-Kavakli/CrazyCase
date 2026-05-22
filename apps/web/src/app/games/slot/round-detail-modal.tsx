'use client';

import { useEffect, useState } from 'react';
import { Copy, ShieldCheck } from 'lucide-react';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import { detectWins, slotSpin } from '@crazycase/game-slot';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/typography';
import { formatCC } from '@/lib/format';
import type { SlotRoundStat } from '@/lib/slot-stats';
import { SymbolTile, SYMBOL_LABEL } from './symbol-tile';
import { slotTier } from './history-strip';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: SlotRoundStat | null;
}

interface VerificationState {
  status: 'idle' | 'verifying' | 'verified' | 'mismatch';
  hashOk?: boolean;
  gridOk?: boolean;
  payoutOk?: boolean;
  computedMultiplier?: number;
}

const TIER_COLOR = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
} as const;

export function RoundDetailModal({ open, onOpenChange, round }: Props) {
  const [verify, setVerify] = useState<VerificationState>({ status: 'idle' });

  useEffect(() => {
    setVerify({ status: 'idle' });
    if (!open || round === null) return;
    void runVerification(round, setVerify);
  }, [open, round]);

  if (round === null) return null;

  const payout = BigInt(round.payoutCC);
  const bet = BigInt(round.betCC);
  const net = payout - bet;
  const won = net > 0n;
  const tier = slotTier(round.multiplier);
  const winningPositions = new Set<string>();
  for (const w of round.wins) {
    for (const [c, r] of w.positions) winningPositions.add(`${c},${r}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <Badge size="sm" tone={won ? 'accent' : 'neutral'} className="self-start">
            <span style={{ color: TIER_COLOR[tier] }}>
              {round.multiplier === 0 ? '0×' : `${round.multiplier.toLocaleString('en-US')}×`}
            </span>{' '}
            · {round.wins.length} grup
          </Badge>
          <DialogTitle>Spin detayı</DialogTitle>
          <DialogDescription>
            Server seed&apos;i kullanarak grid&apos;i kendin yeniden hesapla. Tüm doğrulama tarayıcında
            çalışır — server&apos;a gitmez.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <FieldRow label="Bahis" value={`${formatCC(bet)} CC`} />
            <FieldRow label="Ödeme" value={`${formatCC(payout)} CC`} />
            <FieldRow
              label="Net"
              value={`${net >= 0n ? '+' : ''}${formatCC(net)} CC`}
              accentClass={
                net >= 0n
                  ? 'text-[color:var(--color-system-green)]'
                  : 'text-[color:var(--color-system-red)]'
              }
            />
          </div>

          <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
              Grid
            </div>
            <div
              className="grid grid-cols-5 gap-1.5"
              style={{ aspectRatio: '5 / 3' }}
            >
              {round.grid.map((col, c) =>
                col.map((sym, r) => (
                  <div key={`${c}-${r}`} className="h-full w-full">
                    <SymbolTile
                      symbol={sym}
                      winning={winningPositions.has(`${c},${r}`)}
                      dimmed={winningPositions.size > 0 && !winningPositions.has(`${c},${r}`)}
                      size="md"
                    />
                  </div>
                )),
              )}
            </div>
            {round.wins.length > 0 && (
              <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {round.wins.map((w) => (
                  <li
                    key={w.symbol}
                    className="flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-surface-secondary)] p-2"
                  >
                    <div className="h-7 w-7 shrink-0">
                      <SymbolTile symbol={w.symbol} size="sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-semibold text-[color:var(--color-label-primary)]">
                        {SYMBOL_LABEL[w.symbol]} × {w.count}
                      </div>
                      <div className="text-[11px] text-[color:var(--color-label-tertiary)]">
                        {w.multiplier.toLocaleString('en-US')}× ödeme
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <PFField label="Server seed hash" value={round.serverSeedHash} mono copyable />
          <PFField label="Revealed server seed" value={round.revealedServerSeed} mono copyable />
          <PFField label="Client seed" value={round.clientSeed} mono copyable />
          <PFField label="Nonce" value={String(round.nonce)} />

          <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
                Doğrulama
              </div>
              {verify.status === 'verifying' && (
                <Text variant="caption" as="span">
                  Hesaplanıyor…
                </Text>
              )}
              {verify.status === 'verified' && (
                <Badge size="xs" color="#34c759">
                  Eşleşti
                </Badge>
              )}
              {verify.status === 'mismatch' && (
                <Badge size="xs" color="#ff3b30">
                  Hatalı
                </Badge>
              )}
            </div>
            <div className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
              <VRow label="SHA-256(serverSeed) → hash" ok={verify.hashOk} />
              <VRow label="HMAC → slotSpin → grid" ok={verify.gridOk} />
              <VRow
                label="detectWins.totalMultiplier"
                ok={verify.payoutOk}
                detail={verify.computedMultiplier?.toLocaleString('en-US')}
              />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VRow({ label, ok, detail }: { label: string; ok?: boolean; detail?: string }) {
  return (
    <div>
      <span className="text-[color:var(--color-label-tertiary)]">{label}:</span>{' '}
      <span
        className={
          ok === true
            ? 'text-[color:var(--color-system-green)]'
            : ok === false
              ? 'text-[color:var(--color-system-red)]'
              : ''
        }
      >
        {ok === undefined ? '—' : ok ? (detail !== undefined ? `OK · ${detail}` : 'OK') : 'FAIL'}
      </span>
    </div>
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
          <Button variant="ghost" size="sm" onClick={onCopy} aria-label="Kopyala" className="-mr-2">
            <Copy className="h-3 w-3" aria-hidden />
            {copied ? 'Kopyalandı' : 'Kopyala'}
          </Button>
        )}
      </div>
      <div
        className={`mt-1 text-[12px] text-[color:var(--color-label-primary)] ${mono === true ? 'break-all font-mono' : ''}`}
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
        className={`mt-0.5 text-[14px] font-semibold tabular-nums ${accentClass ?? 'text-[color:var(--color-label-primary)]'}`}
      >
        {value}
      </div>
    </div>
  );
}

async function runVerification(
  round: SlotRoundStat,
  set: (s: VerificationState) => void,
): Promise<void> {
  set({ status: 'verifying' });
  try {
    const expectedHash = await hashServerSeed(round.revealedServerSeed);
    const hashOk = expectedHash === round.serverSeedHash;
    const rngRaw = await computeHMAC(round.revealedServerSeed, round.clientSeed, round.nonce);
    const computedGrid = slotSpin(rngRaw);
    const { totalMultiplier } = detectWins(computedGrid);

    const gridOk =
      computedGrid.length === round.grid.length &&
      computedGrid.every(
        (col, c) =>
          col.length === round.grid[c]!.length &&
          col.every((sym, r) => sym === round.grid[c]![r]),
      );
    const payoutOk = totalMultiplier === round.multiplier;

    set({
      status: hashOk && gridOk && payoutOk ? 'verified' : 'mismatch',
      hashOk,
      gridOk,
      payoutOk,
      computedMultiplier: totalMultiplier,
    });
  } catch {
    set({ status: 'mismatch' });
  }
}
