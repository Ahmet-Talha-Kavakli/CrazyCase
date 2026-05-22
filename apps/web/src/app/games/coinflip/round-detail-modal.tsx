'use client';

import { useEffect, useState } from 'react';
import { Copy, ShieldCheck } from 'lucide-react';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import { coinflipResult, coinflipParity, type CoinflipSide } from '@crazycase/game-coinflip';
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
import type { CoinflipSerialised } from '@/lib/coinflip-lobby';
import { sideColor, sideLabel } from './side-tokens';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cf: CoinflipSerialised | null;
}

interface VerificationState {
  status: 'idle' | 'verifying' | 'verified' | 'mismatch' | 'unrevealed';
  rngRaw?: string;
  recomputedSide?: CoinflipSide;
  parity?: 0 | 1;
}

export function RoundDetailModal({ open, onOpenChange, cf }: Props) {
  const [verify, setVerify] = useState<VerificationState>({ status: 'idle' });

  useEffect(() => {
    setVerify({ status: 'idle' });
    if (!open || cf === null) return;
    if (cf.revealedServerSeed === null || cf.result === null) {
      setVerify({ status: 'unrevealed' });
      return;
    }
    void runVerification(cf, setVerify);
  }, [open, cf]);

  if (cf === null) return null;

  const winnerSide = cf.result?.winnerSide ?? null;
  const winnerColor = winnerSide !== null ? sideColor(winnerSide) : 'var(--color-label-secondary)';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <Badge size="sm" tone="accent" className="self-start">
            Coinflip
          </Badge>
          <DialogTitle>Round detayı</DialogTitle>
          <DialogDescription>
            Aynı (server seed, client seed, nonce) ile sonucu kendin doğrula. Tüm hesaplama
            tarayıcında çalışır.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <FieldRow
            label="Kazanan taraf"
            value={winnerSide !== null ? `${sideLabel(winnerSide)} · parite ${cf.result?.rngParity}` : '—'}
            color={winnerColor}
          />
          <FieldRow label="Bahis" value={`${cf.betCC} CC`} />
          <FieldRow label="Ödül" value={cf.result?.payoutCC ? `${cf.result.payoutCC} CC` : '—'} />

          {cf.revealedServerSeed === null ? (
            <div className="rounded-[--radius-md] border border-[color:var(--color-system-yellow)]/40 bg-[color:var(--color-system-yellow)]/10 p-3 text-[12px] text-[color:var(--color-system-yellow)]">
              Bu coinflip henüz sonuçlanmadı; server seed ancak settle olduktan sonra açılır.
            </div>
          ) : (
            <>
              <FieldRow label="Server seed hash" value={cf.serverSeedHash} copyable mono />
              <FieldRow label="Revealed server seed" value={cf.revealedServerSeed} copyable mono />
              <FieldRow label="Client seed" value={cf.clientSeed} copyable mono />
              <FieldRow label="Nonce" value={String(cf.nonce)} />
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
                {verify.rngRaw !== undefined && (
                  <div className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
                    <div>
                      <span className="text-[color:var(--color-label-tertiary)]">HMAC:</span>{' '}
                      <span className="break-all">{verify.rngRaw}</span>
                    </div>
                    <div>
                      <span className="text-[color:var(--color-label-tertiary)]">İlk byte:</span>{' '}
                      <span className="font-semibold tabular-nums text-[color:var(--color-label-primary)]">
                        0x{verify.rngRaw.slice(0, 2)} · parite {verify.parity}
                      </span>
                    </div>
                    <div>
                      <span className="text-[color:var(--color-label-tertiary)]">Yeniden hesaplanmış taraf:</span>{' '}
                      <span
                        className="font-semibold tabular-nums"
                        style={{
                          color: verify.recomputedSide !== undefined ? sideColor(verify.recomputedSide) : undefined,
                        }}
                      >
                        {verify.recomputedSide !== undefined ? sideLabel(verify.recomputedSide) : '—'}
                      </span>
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
  color,
}: {
  label: string;
  value: string;
  copyable?: boolean;
  mono?: boolean;
  color?: string;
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
        className={`mt-1 text-[12px] ${mono === true ? 'break-all font-mono' : ''}`}
        style={{ color: color ?? 'var(--color-label-primary)' }}
      >
        {value}
      </div>
    </div>
  );
}

async function runVerification(cf: CoinflipSerialised, set: (s: VerificationState) => void) {
  if (cf.revealedServerSeed === null || cf.result === null) return;
  set({ status: 'verifying' });
  try {
    const expectedHash = await hashServerSeed(cf.revealedServerSeed);
    if (expectedHash !== cf.serverSeedHash) {
      set({ status: 'mismatch' });
      return;
    }
    const rngRaw = await computeHMAC(cf.revealedServerSeed, cf.clientSeed, cf.nonce);
    const parity = coinflipParity(rngRaw);
    const recomputed = coinflipResult(rngRaw);
    const matches = recomputed === cf.result.winnerSide && rngRaw === cf.result.rngRaw;
    set({
      status: matches ? 'verified' : 'mismatch',
      rngRaw,
      parity,
      recomputedSide: recomputed,
    });
  } catch {
    set({ status: 'mismatch' });
  }
}
