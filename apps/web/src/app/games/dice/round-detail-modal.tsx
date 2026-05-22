'use client';

import { useEffect, useState } from 'react';
import { Copy, ShieldCheck } from 'lucide-react';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import { diceRoll } from '@crazycase/game-dice';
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
import type { DiceRoundStat } from '@/lib/dice-stats';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: DiceRoundStat | null;
}

interface VerificationState {
  status: 'idle' | 'verifying' | 'verified' | 'mismatch';
  hashOk?: boolean;
  rollOk?: boolean;
  computedRoll?: number;
}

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <Badge
            size="sm"
            color={round.won ? undefined : '#ff3b30'}
            tone={round.won ? 'accent' : undefined}
            className="self-start"
          >
            {round.won ? `Win · ${round.multiplier.toFixed(2)}×` : 'Loss'}
          </Badge>
          <DialogTitle>Round detayı</DialogTitle>
          <DialogDescription>
            Aynı (server seed, client seed, nonce) ile zar atışını kendin doğrula. Tüm hesaplama
            tarayıcında çalışır — server'a gitmiyor.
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
            <div className="mb-2 flex items-center justify-between">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                Pick · Roll
              </div>
              <div className="text-[11px] text-[color:var(--color-label-secondary)]">
                {(round.probability * 100).toFixed(2)}% şans
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[--radius-sm] bg-[color:var(--color-surface-primary)] px-3 py-2.5 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                  Pick
                </div>
                <div className="mt-0.5 text-[18px] font-bold tabular-nums">
                  {round.direction === 'under' ? '<' : '>'} {round.target.toFixed(2)}
                </div>
              </div>
              <div
                className="rounded-[--radius-sm] px-3 py-2.5 text-center"
                style={{
                  background: round.won
                    ? 'color-mix(in srgb, var(--color-system-green) 18%, transparent)'
                    : 'color-mix(in srgb, var(--color-system-red) 18%, transparent)',
                  boxShadow: `inset 0 0 0 1px ${round.won ? 'var(--color-system-green)' : 'var(--color-system-red)'}55`,
                }}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                  Roll
                </div>
                <div
                  className="mt-0.5 text-[18px] font-bold tabular-nums"
                  style={{
                    color: round.won
                      ? 'var(--color-system-green)'
                      : 'var(--color-system-red)',
                  }}
                >
                  {round.roll.toFixed(2)}
                </div>
              </div>
            </div>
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
              <div>
                <span className="text-[color:var(--color-label-tertiary)]">SHA-256(serverSeed) → hash:</span>{' '}
                <span
                  className={
                    verify.hashOk === true
                      ? 'text-[color:var(--color-system-green)]'
                      : verify.hashOk === false
                        ? 'text-[color:var(--color-system-red)]'
                        : ''
                  }
                >
                  {verify.hashOk === undefined ? '—' : verify.hashOk ? 'OK' : 'FAIL'}
                </span>
              </div>
              <div>
                <span className="text-[color:var(--color-label-tertiary)]">HMAC → diceRoll:</span>{' '}
                <span
                  className={
                    verify.rollOk === true
                      ? 'text-[color:var(--color-system-green)]'
                      : verify.rollOk === false
                        ? 'text-[color:var(--color-system-red)]'
                        : ''
                  }
                >
                  {verify.computedRoll === undefined
                    ? '—'
                    : `${verify.computedRoll.toFixed(8)}`}
                </span>
              </div>
            </div>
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

async function runVerification(round: DiceRoundStat, set: (s: VerificationState) => void) {
  set({ status: 'verifying' });
  try {
    const expectedHash = await hashServerSeed(round.revealedServerSeed);
    const hashOk = expectedHash === round.serverSeedHash;
    const rngRaw = await computeHMAC(round.revealedServerSeed, round.clientSeed, round.nonce);
    const computedRoll = diceRoll(rngRaw);
    const rollOk = Math.abs(computedRoll - round.roll) < 1e-8;
    set({
      status: hashOk && rollOk ? 'verified' : 'mismatch',
      hashOk,
      rollOk,
      computedRoll,
    });
  } catch {
    set({ status: 'mismatch' });
  }
}
