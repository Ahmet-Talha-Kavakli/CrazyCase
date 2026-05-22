'use client';

import { useEffect, useState } from 'react';
import { Copy, ShieldCheck, Zap } from 'lucide-react';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import { crashPlusPoint } from '@crazycase/game-crash-plus';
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

interface Round {
  roundId: number;
  crashPoint: number;
  rushed: boolean;
  revealedServerSeed?: string;
  serverSeedHash?: string;
  nonce?: number;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: Round | null;
}

interface VerificationState {
  status: 'idle' | 'verifying' | 'verified' | 'mismatch';
  rngRaw?: string;
  recomputedMultiplier?: number;
  recomputedRushed?: boolean;
  hashCheck?: 'pending' | 'ok' | 'fail';
}

export function RoundDetailModal({ open, onOpenChange, round }: Props) {
  const [verify, setVerify] = useState<VerificationState>({ status: 'idle' });

  useEffect(() => {
    setVerify({ status: 'idle' });
    if (!open || round === null) return;
    if (
      round.revealedServerSeed === undefined ||
      round.serverSeedHash === undefined ||
      round.nonce === undefined
    ) {
      return;
    }
    void runVerification(round, setVerify);
  }, [open, round]);

  if (round === null) return null;

  const clientSeed = `round-${round.roundId}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2 self-start">
            <Badge size="sm" tone="accent">
              Round #{round.roundId}
            </Badge>
            {round.rushed && (
              <Badge size="sm" color="#ff3b30" className="flex items-center gap-1">
                <Zap className="h-3 w-3" aria-hidden />
                RUSH
              </Badge>
            )}
          </div>
          <DialogTitle>Round detayı</DialogTitle>
          <DialogDescription>
            Aynı (server seed, client seed, nonce) ile Crash+ çarpanını kendin doğrula. Bu modaldaki
            tüm hesaplama tarayıcında çalışır — server'a gitmiyor.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <FieldRow label="Crash point" value={`${round.crashPoint.toFixed(2)}×`} />
          <FieldRow label="Rush?" value={round.rushed ? 'EVET · 1.00× anlık' : 'Hayır'} />
          {round.revealedServerSeed === undefined ? (
            <div className="rounded-[--radius-md] border border-[color:var(--color-system-yellow)]/40 bg-[color:var(--color-system-yellow)]/10 p-3 text-[12px] text-[color:var(--color-system-yellow)]">
              Bu round'un seed'i henüz açıklanmadı (yeni round başlayınca açıklanır).
            </div>
          ) : (
            <>
              <FieldRow label="Server seed hash" value={round.serverSeedHash ?? '—'} copyable mono />
              <FieldRow label="Revealed server seed" value={round.revealedServerSeed} copyable mono />
              <FieldRow label="Client seed" value={clientSeed} copyable mono />
              <FieldRow label="Nonce" value={String(round.nonce)} />
              <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-system-orange)]" aria-hidden />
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
                {verify.rngRaw !== undefined && (
                  <div className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
                    <div>
                      <span className="text-[color:var(--color-label-tertiary)]">HMAC:</span>{' '}
                      <span className="break-all">{verify.rngRaw}</span>
                    </div>
                    <div>
                      <span className="text-[color:var(--color-label-tertiary)]">
                        Yeniden hesaplanmış crash:
                      </span>{' '}
                      <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                        {verify.recomputedMultiplier?.toFixed(2)}×
                      </span>
                      {verify.recomputedRushed === true && (
                        <span className="ml-1 text-[color:var(--color-system-red)]">· RUSH</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FieldRow({
  label,
  value,
  copyable,
  mono,
}: {
  label: string;
  value: string;
  copyable?: boolean;
  mono?: boolean;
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
        {copyable && (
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

async function runVerification(round: Round, set: (s: VerificationState) => void) {
  if (
    round.revealedServerSeed === undefined ||
    round.serverSeedHash === undefined ||
    round.nonce === undefined
  ) {
    return;
  }
  set({ status: 'verifying' });
  try {
    const expectedHash = await hashServerSeed(round.revealedServerSeed);
    if (expectedHash !== round.serverSeedHash) {
      set({ status: 'mismatch', hashCheck: 'fail' });
      return;
    }
    const rngRaw = await computeHMAC(round.revealedServerSeed, `round-${round.roundId}`, round.nonce);
    const { crashPoint: recomputed, rushed: recomputedRushed } = crashPlusPoint(rngRaw);
    const matches =
      Math.abs(recomputed - round.crashPoint) < 0.01 && recomputedRushed === round.rushed;
    set({
      status: matches ? 'verified' : 'mismatch',
      rngRaw,
      recomputedMultiplier: recomputed,
      recomputedRushed,
      hashCheck: 'ok',
    });
  } catch {
    set({ status: 'mismatch' });
  }
}
