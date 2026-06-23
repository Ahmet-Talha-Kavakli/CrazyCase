import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, ArrowLeft, Github, ExternalLink } from 'lucide-react';
import { getDropForVerify } from '@/lib/case-opening';
import { formatUsd } from '@/lib/format';
import { RARITY_COLOR, RARITY_GLOW_RGB, RARITY_LABEL } from '@/app/games/case-opening/rarity';

export const dynamic = 'force-dynamic';

export async function generateMetadata(ctx: { params: Promise<{ dropId: string }> }): Promise<Metadata> {
  const { dropId } = await ctx.params;
  return {
    title: `Doğrula · ${dropId.slice(0, 8)}`,
    description: 'Drop sonucunun açık-kaynak verifier ile karşılaştırılabilir tüm parametreleri.',
  };
}

export default async function VerifyDropPage(ctx: { params: Promise<{ dropId: string }> }) {
  const { dropId } = await ctx.params;
  const drop = await getDropForVerify(dropId);
  if (drop === null) notFound();

  const color = RARITY_COLOR[drop.skinRarity];
  const rgb = RARITY_GLOW_RGB[drop.skinRarity];

  return (
    <div className="mx-auto flex max-w-[820px] flex-col gap-6 p-[24px_24px_40px]">
      <Link
        href={`/games/case-opening/${drop.caseSlug}`}
        className="flex items-center gap-1.5 text-[13px] font-semibold transition-colors hover:!text-[color:var(--color-accent)]"
        style={{ color: 'var(--color-label-secondary)' }}
      >
        <ArrowLeft className="size-4" aria-hidden />
        {drop.caseName} kasasına dön
      </Link>

      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5" style={{ color: 'var(--color-accent)' }} aria-hidden />
          <span
            className="text-[11px] font-bold uppercase"
            style={{ letterSpacing: '0.14em', color: 'var(--color-accent)' }}
          >
            Provably fair · Doğrulanabilir
          </span>
        </div>
        <h1
          className="text-[28px] font-extrabold tracking-tight"
          style={{ color: 'var(--color-label-primary)' }}
        >
          Drop doğrulaması
        </h1>
        <p className="text-[13px]" style={{ color: 'var(--color-label-secondary)' }}>
          Aşağıdaki parametreleri açık-kaynak verifier ile karşılaştırarak sonucun manipüle edilmediğini kanıtlayabilirsin.
        </p>
      </header>

      {/* Result preview */}
      <div
        className="flex items-center gap-4 rounded-[14px] border p-4"
        style={{
          background: `linear-gradient(180deg, rgba(${rgb}, 0.10) 0%, var(--color-surface-primary) 70%)`,
          borderColor: 'var(--color-border-default)',
        }}
      >
        <div
          className="grid h-[100px] w-[160px] shrink-0 place-items-center rounded-[10px]"
          style={{ background: `radial-gradient(ellipse at center, rgba(${rgb}, 0.28), transparent 70%)` }}
        >
          {drop.skinImageUrl !== null ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={drop.skinImageUrl}
              alt=""
              className="max-h-[90px] max-w-[150px] object-contain"
            />
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <span
            className="text-[10px] font-bold uppercase"
            style={{ letterSpacing: '0.10em', color }}
          >
            {RARITY_LABEL[drop.skinRarity]}
          </span>
          <span
            className="text-[18px] font-extrabold"
            style={{ color: 'var(--color-label-primary)' }}
          >
            {drop.skinName}
          </span>
          <span
            className="text-[16px] font-extrabold tabular-nums"
            style={{ color }}
          >
            {formatUsd(drop.valueCC)}
          </span>
        </div>
        {drop.isDemo && (
          <span
            className="rounded-[6px] border px-2 py-1 text-[10px] font-bold uppercase"
            style={{
              background: 'rgba(245,179,0,0.10)',
              borderColor: '#f5b300',
              color: '#a16e00',
              letterSpacing: '0.10em',
            }}
          >
            Demo
          </span>
        )}
      </div>

      {/* PF parameters */}
      <div
        className="flex flex-col gap-3 rounded-[14px] border p-5"
        style={{
          background: 'var(--color-surface-primary)',
          borderColor: 'var(--color-border-default)',
        }}
      >
        <h2
          className="text-[14px] font-bold uppercase"
          style={{ letterSpacing: '0.08em', color: 'var(--color-label-secondary)' }}
        >
          Provably fair parametreleri
        </h2>
        <ParamRow label="Drop ID" value={drop.dropId} />
        <ParamRow label="Case" value={`${drop.caseName} (${drop.caseSlug})`} />
        <ParamRow label="Server seed hash (önceden açıklanmıştı)" value={drop.serverSeedHash} mono />
        <ParamRow label="Server seed (reveal)" value={drop.serverSeed} mono />
        <ParamRow label="Client seed" value={drop.clientSeed} mono />
        <ParamRow label="Nonce" value={drop.nonce.toString()} mono />
        <ParamRow label="HMAC-SHA256 (rngRaw)" value={drop.rngRaw} mono />
        <ParamRow
          label="Drop zamanı"
          value={new Date(drop.createdAt).toLocaleString('tr-TR')}
        />
      </div>

      {/* Verifier links */}
      <div className="flex flex-wrap gap-2">
        <a
          href="https://github.com/Ahmet-Talha-Kavas/crazycase-verifier"
          target="_blank"
          rel="noreferrer"
          className="flex h-11 items-center gap-2 rounded-[10px] border px-4 text-[13px] font-bold transition-colors hover:!border-[color:var(--color-accent)]"
          style={{
            background: 'var(--color-surface-tertiary)',
            borderColor: 'var(--color-border-default)',
            color: 'var(--color-label-primary)',
          }}
        >
          <Github className="size-4" aria-hidden />
          Verifier reposu
          <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>

      {/* How */}
      <div
        className="flex flex-col gap-2 rounded-[14px] border p-4 text-[12px]"
        style={{
          background: 'var(--color-surface-tertiary)',
          borderColor: 'var(--color-border-subtle)',
          color: 'var(--color-label-secondary)',
        }}
      >
        <span className="font-bold" style={{ color: 'var(--color-label-primary)' }}>Nasıl doğrularım?</span>
        <ol className="ml-4 list-decimal space-y-1">
          <li>Verifier reposundaki <code className="rounded-[4px] bg-[color:var(--color-surface-primary)] px-1 py-0.5 text-[11px]">verifyCaseOpen</code> fonksiyonunu indir.</li>
          <li>Yukarıdaki <code className="rounded-[4px] bg-[color:var(--color-surface-primary)] px-1 py-0.5 text-[11px]">server_seed</code>, <code className="rounded-[4px] bg-[color:var(--color-surface-primary)] px-1 py-0.5 text-[11px]">client_seed</code>, <code className="rounded-[4px] bg-[color:var(--color-surface-primary)] px-1 py-0.5 text-[11px]">nonce</code> değerlerini gir.</li>
          <li>Çıktıdaki HMAC, yukarıdaki <code className="rounded-[4px] bg-[color:var(--color-surface-primary)] px-1 py-0.5 text-[11px]">rngRaw</code> ile birebir aynı olmalı.</li>
          <li>SHA-256(server_seed) = server_seed_hash → spin başında açıkladığımız hash.</li>
        </ol>
      </div>
    </div>
  );
}

function ParamRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-1 border-b py-2 last:border-b-0" style={{ borderColor: 'var(--color-border-subtle)' }}>
      <span
        className="text-[10px] font-bold uppercase"
        style={{ letterSpacing: '0.10em', color: 'var(--color-label-tertiary)' }}
      >
        {label}
      </span>
      <span
        className={mono ? 'break-all text-[12px] tabular-nums' : 'text-[13px] font-semibold'}
        style={{
          color: 'var(--color-label-primary)',
          fontFamily: mono ? 'ui-monospace, SF Mono, Menlo, monospace' : undefined,
        }}
      >
        {value}
      </span>
    </div>
  );
}
