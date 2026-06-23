'use client';

import { X, Github } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  caseName: string;
}

export function ProvablyFairPanel({ open, onClose, caseName }: Props) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6"
      style={{ background: 'rgba(10,13,20,0.65)', backdropFilter: 'blur(6px)' }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[520px] rounded-[18px] border p-6"
        style={{
          background: 'var(--color-surface-primary)',
          borderColor: 'var(--color-border-default)',
          boxShadow: '0 20px 60px rgba(0,0,0,0.30)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-[8px] transition-colors hover:bg-[color:var(--color-surface-tertiary)]"
          style={{ color: 'var(--color-label-tertiary)' }}
          aria-label="Kapat"
        >
          <X className="size-4" aria-hidden />
        </button>

        <h2
          className="text-[20px] font-extrabold tracking-tight"
          style={{ color: 'var(--color-label-primary)' }}
        >
          Provably Fair
        </h2>
        <p className="mt-1 text-[13px]" style={{ color: 'var(--color-label-secondary)' }}>
          {caseName} açılışlarında sonuç önceden hesaplanmış server seed + senin client seed + nonce ile imzalanır.
        </p>

        <div className="mt-5 flex flex-col gap-3">
          <Step
            n={1}
            title="Server seed hash"
            body="Spin başlamadan önce SHA-256 hash yayınlanır. Sonuç ondan üretilir, sonradan değiştirilemez."
          />
          <Step
            n={2}
            title="Client seed"
            body="Tarayıcı her drop'a yeni bir client seed üretir. İstersen kendin de belirleyebilirsin."
          />
          <Step
            n={3}
            title="Reveal"
            body="Drop sonrası hem server seed hem hash görünür. Her ikisini açık-kaynak verifier ile karşılaştır."
          />
        </div>

        <a
          href="https://github.com/Ahmet-Talha-Kavas/crazycase-verifier"
          target="_blank"
          rel="noreferrer"
          className="mt-5 flex h-11 items-center justify-center gap-2 rounded-[10px] border text-[13px] font-bold transition-colors hover:!border-[color:var(--color-accent)]"
          style={{
            background: 'var(--color-surface-tertiary)',
            borderColor: 'var(--color-border-default)',
            color: 'var(--color-label-primary)',
          }}
        >
          <Github className="size-4" aria-hidden />
          Verifier reposunu aç
        </a>
      </div>
    </div>
  );
}

function Step({ n, title, body }: { n: number; title: string; body: string }) {
  return (
    <div className="flex gap-3">
      <span
        className="grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-extrabold"
        style={{
          background: 'rgba(34,160,107,0.12)',
          color: 'var(--color-accent)',
        }}
      >
        {n}
      </span>
      <div>
        <div className="text-[13px] font-bold" style={{ color: 'var(--color-label-primary)' }}>
          {title}
        </div>
        <div className="mt-0.5 text-[12px]" style={{ color: 'var(--color-label-secondary)' }}>
          {body}
        </div>
      </div>
    </div>
  );
}
