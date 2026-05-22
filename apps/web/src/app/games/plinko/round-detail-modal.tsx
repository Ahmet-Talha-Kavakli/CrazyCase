'use client';

import { useEffect, useMemo, useState } from 'react';
import { Copy, ShieldCheck } from 'lucide-react';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import {
  plinkoBucketFromPath,
  plinkoMultiplier,
  plinkoPath,
  plinkoTier,
} from '@crazycase/game-plinko';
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
import type { PlinkoRoundStat } from '@/lib/plinko-stats';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  round: PlinkoRoundStat | null;
}

interface VerificationState {
  status: 'idle' | 'verifying' | 'verified' | 'mismatch';
  hashOk?: boolean;
  pathOk?: boolean;
  bucketOk?: boolean;
  computedBucket?: number;
}

const TIER_COLOR: Record<ReturnType<typeof plinkoTier>, string> = {
  red: 'var(--color-system-red)',
  orange: 'var(--color-system-orange)',
  yellow: 'var(--color-system-yellow)',
  green: 'var(--color-system-green)',
  blue: 'var(--color-accent)',
};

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
  const tier = plinkoTier(round.multiplier);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <Badge size="sm" color={TIER_COLOR[tier].startsWith('var') ? undefined : TIER_COLOR[tier]} tone={won ? 'accent' : 'neutral'} className="self-start">
            {round.multiplier.toFixed(2)}× · Kova #{round.bucketIndex} · {round.rows} sıra · {round.risk}
          </Badge>
          <DialogTitle>Round detayı</DialogTitle>
          <DialogDescription>
            Server seed'i kullanarak top yörüngesini kendin yeniden hesapla. Tüm doğrulama
            tarayıcında çalışır — server'a gitmez.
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

          <PathDiagram path={round.path} bucketIndex={round.bucketIndex} rows={round.rows} />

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
              <VRow label="HMAC → plinkoPath" ok={verify.pathOk} />
              <VRow
                label="bucketIndex"
                ok={verify.bucketOk}
                detail={verify.computedBucket !== undefined ? `${verify.computedBucket}` : undefined}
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

function PathDiagram({
  path,
  bucketIndex,
  rows,
}: {
  path: PlinkoRoundStat['path'];
  bucketIndex: number;
  rows: PlinkoRoundStat['rows'];
}) {
  // Compact trajectory visualisation — overlays the reconstructed peg path on
  // a mini grid. Bucket lights up to confirm the recompute.
  const geom = useMemo(() => {
    const width = 100;
    const pad = 4;
    const usableW = width - pad * 2;
    const ROW_GAP = 4.5;
    const PEG_GAP_X = 4.5;
    const top = 6;
    const pegs: { x: number; y: number }[][] = [];
    const mid = width / 2;
    for (let r = 0; r < rows; r++) {
      const count = r + 3;
      const rowWidth = (count - 1) * PEG_GAP_X;
      const startX = mid - rowWidth / 2;
      const y = top + r * ROW_GAP;
      const row: { x: number; y: number }[] = [];
      for (let i = 0; i < count; i++) row.push({ x: startX + i * PEG_GAP_X, y });
      pegs.push(row);
    }
    const bottomCount = rows + 1;
    const bottomSpan = (rows + 1) * PEG_GAP_X;
    const bucketStartX = mid - bottomSpan / 2;
    const bucketW = bottomSpan / bottomCount;
    const bucketY = top + (rows - 1) * ROW_GAP + ROW_GAP * 0.85;
    const buckets = Array.from({ length: bottomCount }, (_, k) => ({
      x: bucketStartX + k * bucketW,
      w: bucketW,
      y: bucketY,
    }));
    const height = bucketY + 6;
    return { width, height, pegs, buckets, top, ROW_GAP, PEG_GAP_X, pad, usableW };
  }, [rows]);

  const points = useMemo(() => {
    const list: { x: number; y: number }[] = [];
    list.push({ x: geom.width / 2, y: geom.top - geom.ROW_GAP * 0.8 });
    let col = 1;
    list.push(geom.pegs[0]![col]!);
    for (let r = 0; r < rows; r++) {
      if (path[r] === 'R') col += 1;
      if (r + 1 < rows) list.push(geom.pegs[r + 1]![col]!);
      else {
        const b = geom.buckets[Math.max(0, Math.min(rows, col - 1))]!;
        list.push({ x: b.x + b.w / 2, y: b.y + 2 });
      }
    }
    return list;
  }, [geom, path, rows]);

  const pathD = points
    .map((p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `L ${p.x} ${p.y}`))
    .join(' ');

  return (
    <div className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3">
      <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
        <span>Yörünge</span>
        <span>Kova #{bucketIndex}</span>
      </div>
      <svg
        viewBox={`0 0 ${geom.width} ${geom.height}`}
        preserveAspectRatio="xMidYMid meet"
        className="block h-auto w-full"
      >
        {geom.pegs.map((row, r) =>
          row.map((p, i) => (
            <circle
              key={`p-${r}-${i}`}
              cx={p.x}
              cy={p.y}
              r={Math.max(0.35, 0.8 - rows * 0.02)}
              fill="rgba(255,255,255,0.6)"
            />
          )),
        )}
        {geom.buckets.map((b, k) => (
          <rect
            key={`b-${k}`}
            x={b.x + 0.1}
            y={b.y}
            width={b.w - 0.2}
            height={4}
            rx={0.5}
            fill={k === bucketIndex ? 'var(--color-accent)' : 'rgba(255,255,255,0.08)'}
          />
        ))}
        <path d={pathD} stroke="var(--color-accent)" strokeWidth={0.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={`pt-${i}`} cx={p.x} cy={p.y} r={0.5} fill="var(--color-accent)" />
        ))}
      </svg>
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
  round: PlinkoRoundStat,
  set: (s: VerificationState) => void,
): Promise<void> {
  set({ status: 'verifying' });
  try {
    const expectedHash = await hashServerSeed(round.revealedServerSeed);
    const hashOk = expectedHash === round.serverSeedHash;
    const rngRaw = await computeHMAC(round.revealedServerSeed, round.clientSeed, round.nonce);
    const computedPath = plinkoPath(rngRaw, round.rows);
    const computedBucket = plinkoBucketFromPath(computedPath);
    const computedMul = plinkoMultiplier(round.rows, round.risk, computedBucket);
    const pathOk =
      computedPath.length === round.path.length &&
      computedPath.every((s, i) => s === round.path[i]);
    const bucketOk = computedBucket === round.bucketIndex && computedMul === round.multiplier;
    set({
      status: hashOk && pathOk && bucketOk ? 'verified' : 'mismatch',
      hashOk,
      pathOk,
      bucketOk,
      computedBucket,
    });
  } catch {
    set({ status: 'mismatch' });
  }
}
