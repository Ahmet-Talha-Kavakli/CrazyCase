'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, Search, Lock, Globe, Loader2, Minus, Plus } from 'lucide-react';
import { formatUsd } from '@/lib/format';
import { applyEntryFee } from '@/lib/case-battles-shared';
import { CaseArt } from '../case-opening/case-art';
import { RARITY_GLOW_RGB, RARITY_ORDER } from '../case-opening/rarity';
import type { SkinRarity } from '@/lib/case-opening';
import type { LobbyCase } from './lobby';
import type { BattleSerialised } from '@/lib/case-battle-room';

interface Props {
  cases: LobbyCase[];
  onClose: () => void;
}

type Format = '1v1' | '2v2' | '1v1v1' | '1v1v1v1' | '3v3' | 'group';
type Mode = 'classic' | 'crazy' | 'terminal' | 'group';

const FORMAT_OPTIONS: { value: Format; label: string; sub: string }[] = [
  { value: '1v1',      label: '1v1',     sub: '2 oyuncu' },
  { value: '1v1v1',    label: '1v1v1',   sub: '3 oyuncu' },
  { value: '1v1v1v1',  label: '1v1v1v1', sub: '4 oyuncu' },
  { value: '2v2',      label: '2v2',     sub: '2 takım' },
  { value: '3v3',      label: '3v3',     sub: '2 takım' },
  { value: 'group',    label: 'Group',   sub: 'pot böl' },
];

const MODE_OPTIONS: { value: Mode; label: string; sub: string }[] = [
  { value: 'classic',  label: 'Classic',  sub: 'En yüksek' },
  { value: 'crazy',    label: 'Crazy',    sub: 'En düşük' },
  { value: 'terminal', label: 'Terminal', sub: 'Son kasa' },
  { value: 'group',    label: 'Group',    sub: 'Eşit böl' },
];

const MAX_CASES = 25;

export function CreateBattleModal({ cases, onClose }: Props) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [format, setFormat] = useState<Format>('1v1');
  const [mode, setMode] = useState<Mode>('classic');
  const [isPrivate, setIsPrivate] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalCount = useMemo(
    () => Object.values(picked).reduce((s, n) => s + n, 0),
    [picked],
  );

  const buyInCC = useMemo(() => {
    let sum = 0n;
    for (const c of cases) {
      const count = picked[c.slug] ?? 0;
      if (count > 0) sum += BigInt(c.priceCC) * BigInt(count);
    }
    return sum;
  }, [picked, cases]);

  const { totalChargedCC } = applyEntryFee(buyInCC);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === '') return cases;
    return cases.filter((c) => c.name.toLowerCase().includes(q));
  }, [query, cases]);

  function bump(slug: string, delta: number) {
    setPicked((prev) => {
      const cur = prev[slug] ?? 0;
      const next = Math.max(0, cur + delta);
      const otherTotal = totalCount - cur;
      if (next + otherTotal > MAX_CASES) return prev;
      const out = { ...prev };
      if (next === 0) delete out[slug];
      else out[slug] = next;
      return out;
    });
  }

  async function submit() {
    if (totalCount < 1) {
      setError('En az 1 kasa seç.');
      return;
    }
    setBusy(true);
    setError(null);
    const caseSlugs: string[] = [];
    for (const c of cases) {
      const n = picked[c.slug] ?? 0;
      for (let i = 0; i < n; i++) caseSlugs.push(c.slug);
    }
    try {
      const res = await fetch('/api/games/case-battles/lobby/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseSlugs, format, mode, isPrivate }),
      });
      const data = (await res.json()) as { battle?: BattleSerialised; error?: string };
      if (!res.ok || !data.battle) {
        setError(data.error ?? 'Battle oluşturulamadı.');
        setBusy(false);
        return;
      }
      router.push(`/games/case-battles/${data.battle.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ağ hatası.');
      setBusy(false);
    }
  }

  function setFormatSmart(f: Format) {
    setFormat(f);
    if (f === 'group' && mode !== 'group') setMode('group');
    if (f !== 'group' && mode === 'group') setMode('classic');
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[92vh] w-full max-w-[1120px] flex-col overflow-hidden rounded-[18px] border shadow-2xl"
        style={{ background: 'var(--color-surface-primary)', borderColor: 'var(--color-border-default)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between border-b px-6 py-4"
          style={{ borderColor: 'var(--color-border-default)' }}
        >
          <div>
            <div className="text-[18px] font-extrabold" style={{ color: 'var(--color-label-primary)' }}>
              Battle Kur
            </div>
            <div className="mt-0.5 text-[12px]" style={{ color: 'var(--color-label-tertiary)' }}>
              Kasaya tıkla → format/mod ayarla → giriş ücretiyle aç.
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[10px] p-2 transition-colors hover:bg-[color:var(--color-surface-secondary)]"
            aria-label="Kapat"
          >
            <X size={18} style={{ color: 'var(--color-label-secondary)' }} />
          </button>
        </div>

        {/* Body — flex-1 + min-h-0 so scroll works inside children */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[1fr_340px]">
          {/* Left: cases */}
          <div
            className="flex min-h-0 flex-col overflow-hidden border-b lg:border-b-0 lg:border-r"
            style={{ borderColor: 'var(--color-border-default)' }}
          >
            <div className="shrink-0 border-b px-4 py-3" style={{ borderColor: 'var(--color-border-default)' }}>
              <div className="relative">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--color-label-tertiary)' }}
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Kasa ara…"
                  className="h-10 w-full rounded-[10px] border pl-9 pr-3 text-[13px] outline-none focus:!border-[color:var(--color-accent)]"
                  style={{
                    background: 'var(--color-surface-tertiary)',
                    borderColor: 'var(--color-border-default)',
                    color: 'var(--color-label-primary)',
                  }}
                />
              </div>
            </div>
            <div
              className="min-h-0 flex-1 overflow-y-auto p-4"
              style={{ scrollbarGutter: 'stable' }}
            >
              {filtered.length === 0 ? (
                <div
                  className="rounded-[12px] border-[1.5px] border-dashed p-10 text-center text-[13px]"
                  style={{ borderColor: 'var(--color-border-default)', color: 'var(--color-label-tertiary)' }}
                >
                  "{query}" için kasa bulunamadı.
                </div>
              ) : (
                <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>
                  {filtered.map((c) => (
                    <PickerCard
                      key={c.id}
                      cf={c}
                      count={picked[c.slug] ?? 0}
                      onClick={() => bump(c.slug, 1)}
                      onDec={() => bump(c.slug, -1)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: settings + summary */}
          <div className="flex min-h-0 flex-col overflow-y-auto">
            <div className="flex flex-col gap-5 p-5">
              <Section title="Format">
                <div className="grid grid-cols-3 gap-1.5">
                  {FORMAT_OPTIONS.map((f) => (
                    <Chip key={f.value} active={format === f.value} onClick={() => setFormatSmart(f.value)}>
                      <div className="text-[13px] font-extrabold">{f.label}</div>
                      <div className="text-[10px] opacity-70">{f.sub}</div>
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Mod">
                <div className="grid grid-cols-2 gap-1.5">
                  {MODE_OPTIONS.map((m) => (
                    <Chip key={m.value} active={mode === m.value} onClick={() => setMode(m.value)}>
                      <div className="text-[13px] font-extrabold">{m.label}</div>
                      <div className="text-[10px] opacity-70">{m.sub}</div>
                    </Chip>
                  ))}
                </div>
              </Section>

              <Section title="Görünürlük">
                <div className="grid grid-cols-2 gap-1.5">
                  <Chip active={!isPrivate} onClick={() => setIsPrivate(false)}>
                    <Globe size={14} />
                    <span className="text-[12px] font-bold">Public</span>
                  </Chip>
                  <Chip active={isPrivate} onClick={() => setIsPrivate(true)}>
                    <Lock size={14} />
                    <span className="text-[12px] font-bold">Davet</span>
                  </Chip>
                </div>
              </Section>

              <div
                className="rounded-[12px] border p-4"
                style={{ background: 'var(--color-surface-tertiary)', borderColor: 'var(--color-border-default)' }}
              >
                <Row label="Kasa">{totalCount}</Row>
                <Row label="Giriş">{formatUsd(buyInCC)}</Row>
                <div className="my-2 border-t" style={{ borderColor: 'var(--color-border-default)' }} />
                <Row label="Toplam" emphasis>{formatUsd(totalChargedCC)}</Row>
              </div>

              {error !== null && (
                <div
                  className="rounded-[10px] border px-3 py-2 text-[12px] font-semibold"
                  style={{
                    borderColor: 'var(--color-system-red)',
                    color: 'var(--color-system-red)',
                    background: 'rgba(255,69,58,0.08)',
                  }}
                >
                  {error}
                </div>
              )}
            </div>

            {/* Sticky CTA */}
            <div
              className="sticky bottom-0 mt-auto border-t bg-[color:var(--color-surface-primary)] p-4"
              style={{ borderColor: 'var(--color-border-default)' }}
            >
              <button
                type="button"
                onClick={submit}
                disabled={busy || totalCount < 1}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[12px] text-[14px] font-extrabold transition-opacity disabled:opacity-40"
                style={{ background: 'var(--color-accent)', color: 'var(--color-label-inverted)' }}
              >
                {busy && <Loader2 size={16} className="animate-spin" />}
                {busy ? 'Açılıyor…' : `Aç · ${formatUsd(totalChargedCC)}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div
        className="mb-2 text-[10px] font-bold uppercase tracking-[0.10em]"
        style={{ color: 'var(--color-label-tertiary)' }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  // Active = subtle accent ring + accent text on tertiary surface (NOT a solid green block).
  // This keeps hiyerarşi: actionable green is only the final CTA.
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-0.5 rounded-[10px] border px-2 py-2 transition-all"
      style={{
        background: active ? 'rgba(0,122,255,0.10)' : 'var(--color-surface-tertiary)',
        borderColor: active ? 'var(--color-accent)' : 'var(--color-border-default)',
        color: active ? 'var(--color-accent)' : 'var(--color-label-primary)',
        boxShadow: active ? '0 0 0 1px var(--color-accent) inset' : 'none',
      }}
    >
      {children}
    </button>
  );
}

function Row({ label, children, emphasis }: { label: string; children: React.ReactNode; emphasis?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1 text-[12px]">
      <span style={{ color: 'var(--color-label-tertiary)' }}>{label}</span>
      <span
        className={`tabular-nums ${emphasis ? 'text-[15px] font-extrabold' : 'font-semibold'}`}
        style={{ color: 'var(--color-label-primary)' }}
      >
        {children}
      </span>
    </div>
  );
}

function PickerCard({
  cf,
  count,
  onClick,
  onDec,
}: {
  cf: LobbyCase;
  count: number;
  onClick: () => void;
  onDec: () => void;
}) {
  const active = count > 0;

  // Determine the dominant (highest) rarity for the ambient glow.
  let topRarity: SkinRarity = 'milspec';
  for (const r of [...RARITY_ORDER].reverse()) {
    // We don't have rarityDistribution here — derive from topItems instead.
    if (cf.topItems.some((it) => it.rarity === r)) {
      topRarity = r;
      break;
    }
  }
  const topRgb = RARITY_GLOW_RGB[topRarity];
  const overlaySkin = cf.colorTheme !== null && cf.topItems.length > 0 ? cf.topItems[0] : null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex flex-col overflow-hidden rounded-[12px] border text-left transition-all hover:-translate-y-0.5"
      style={{
        background: 'var(--color-surface-tertiary)',
        borderColor: active ? 'var(--color-accent)' : 'var(--color-border-default)',
        boxShadow: active
          ? '0 0 0 1px var(--color-accent), 0 4px 16px rgba(0,122,255,0.15)'
          : '0 1px 4px rgba(0,0,0,0.04)',
      }}
    >
      {/* Ambient glow behind art */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: `radial-gradient(ellipse 70% 60% at 50% 40%, rgba(${topRgb},0.20) 0%, transparent 70%)`,
        }}
        aria-hidden
      />

      {/* Count badge — top-left when active */}
      {active && (
        <div className="absolute left-2 top-2 z-20 flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-extrabold tabular-nums"
          style={{
            background: 'var(--color-accent)',
            color: 'var(--color-label-inverted)',
            boxShadow: '0 2px 8px rgba(0,122,255,0.45)',
          }}
        >
          ×{count}
        </div>
      )}

      {/* +/- controls — always-visible chunky buttons. Decrement is red-tinted when active. */}
      <div className="absolute right-2 top-2 z-20 flex items-center gap-1">
        {active && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDec();
            }}
            className="flex size-9 items-center justify-center rounded-full text-white shadow-[0_2px_8px_rgba(239,68,68,0.45)] transition-transform hover:scale-110 active:scale-95"
            style={{
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
            }}
            aria-label="Azalt"
          >
            <Minus size={16} strokeWidth={3} />
          </button>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="flex size-9 items-center justify-center rounded-full text-white shadow-[0_2px_8px_rgba(22,163,74,0.45)] transition-transform hover:scale-110 active:scale-95"
          style={{
            background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
          }}
          aria-label="Ekle"
        >
          <Plus size={16} strokeWidth={3} />
        </button>
      </div>

      {/* Case art */}
      <div className="relative z-[1] flex h-[130px] items-center justify-center px-2 pt-2">
        <CaseArt
          imageUrl={cf.imageUrl}
          name={cf.name}
          colorTheme={cf.colorTheme}
          overlayImageUrl={overlaySkin?.imageUrl ?? null}
          overlayName={overlaySkin?.name ?? null}
          topRgb={topRgb}
          overlayMaxHeight={70}
          overlayMaxWidthPct={55}
        />
      </div>

      {/* Body */}
      <div className="relative z-[1] flex flex-col gap-1 px-3 pb-3 pt-1">
        <div
          className="truncate text-[11px] font-bold uppercase"
          style={{ color: 'var(--color-label-primary)', letterSpacing: '0.04em' }}
          title={cf.name}
        >
          {cf.name}
        </div>
        <span className="text-[13px] font-extrabold tabular-nums" style={{ color: 'var(--color-label-primary)' }}>
          {formatUsd(BigInt(cf.priceCC))}
        </span>
      </div>
    </button>
  );
}
