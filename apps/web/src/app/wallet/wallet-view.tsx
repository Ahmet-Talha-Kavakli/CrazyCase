'use client';

import { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Crown, Info, Wallet as WalletIcon } from 'lucide-react';
import { formatUsd } from '@/lib/format';
import type { LedgerRow } from './page';

const COL = {
  surface:   '#13161c',
  surface2:  '#0f1217',
  surface3:  '#191d24',
  border:    'rgba(255,255,255,0.06)',
  borderHi:  'rgba(255,255,255,0.14)',
  textHi:    'rgba(255,255,255,0.96)',
  text:      'rgba(255,255,255,0.78)',
  textLo:    'rgba(255,255,255,0.5)',
  textXLo:   'rgba(255,255,255,0.36)',
  accent:    '#10b981',
  accentDim: 'rgba(16,185,129,0.18)',
  accentLo:  'rgba(16,185,129,0.08)',
  warn:      '#f59e0b',
  warnDim:   'rgba(245,158,11,0.16)',
} as const;

interface Summary {
  balanceCC: string;
  lockedCC: string;
  lifetimeWager: string;
  lifetimeProfit: string;
}

/* ─── helpers ────────────────────────────────────────────────────────── */

function relativeTime(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'şimdi';
  if (m < 60) return `${m}dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}sa önce`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}g önce`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

const KIND_MAP: Record<string, { category: 'bets' | 'deposits' | 'withdrawals' | 'bonuses' | 'trades'; label: string }> = {
  bet_place:           { category: 'bets',        label: 'Bahis' },
  bet_win:             { category: 'bets',        label: 'Kazanç' },
  bet_loss:            { category: 'bets',        label: 'Bahis' },
  case_open:           { category: 'bets',        label: 'Case açıldı' },
  case_battle:         { category: 'bets',        label: 'Case Battle' },
  upgrader:            { category: 'bets',        label: 'Upgrader' },
  contracts:           { category: 'bets',        label: 'Contracts' },
  deposit:             { category: 'deposits',    label: 'Yatırım' },
  withdrawal:          { category: 'withdrawals', label: 'Çekim' },
  withdrawal_pending:  { category: 'withdrawals', label: 'Çekim (bekliyor)' },
  withdrawal_complete: { category: 'withdrawals', label: 'Çekim tamamlandı' },
  quest_reward:        { category: 'bonuses',     label: 'Görev ödülü' },
  chest_open:          { category: 'bonuses',     label: 'Sandık' },
  level_up:            { category: 'bonuses',     label: 'Seviye ödülü' },
  rakeback:            { category: 'bonuses',     label: 'Rakeback' },
  daily_login:         { category: 'bonuses',     label: 'Günlük giriş' },
  promo:               { category: 'bonuses',     label: 'Promo kod' },
  skin_trade_in:       { category: 'trades',      label: 'Skin sat' },
  skin_trade_out:      { category: 'trades',      label: 'Skin al' },
};

function categorizeKind(kind: string): { category: string; label: string } {
  return KIND_MAP[kind] ?? { category: 'bonuses', label: kind };
}

/* ─── Balance strip — compact, no oversized hero ─────────────────────── */

function BalanceStrip({ summary, ledgerCount }: { summary: Summary; ledgerCount: number }) {
  const balance = BigInt(summary.balanceCC);
  const locked = BigInt(summary.lockedCC);
  const wager = BigInt(summary.lifetimeWager);

  return (
    <section className="grid gap-2 sm:grid-cols-4">
      <div className="relative overflow-hidden rounded-xl border px-4 py-3 sm:col-span-2" style={{
        borderColor: COL.border, background: COL.surface, minHeight: 76,
      }}>
        <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.accent }}>
          Mevcut Bakiye
        </div>
        <div className="mt-1.5 text-[28px] font-semibold leading-none tabular-nums tracking-tight" style={{ color: COL.textHi }}>
          {formatUsd(balance)}
        </div>
        {locked > 0n && (
          <div className="mt-2 inline-flex items-center gap-1.5 text-[10.5px]" style={{ color: COL.textLo }}>
            <span className="inline-block h-1 w-1 rounded-full" style={{ background: COL.textLo }} />
            Kilitli: <span className="tabular-nums" style={{ color: COL.text }}>{formatUsd(locked)}</span>
          </div>
        )}
      </div>
      <Stat label="Toplam çevrim" value={formatUsd(wager)} accent />
      <VipLink count={ledgerCount} />
    </section>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-xl border px-4 py-3" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 76,
    }}>
      <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
        {label}
      </div>
      <div className="mt-1.5 text-[18px] font-semibold leading-none tabular-nums" style={{
        color: accent === true ? COL.accent : COL.textHi,
      }}>
        {value}
      </div>
    </div>
  );
}

function VipLink({ count }: { count: number }) {
  return (
    <Link
      href="/vip"
      className="group relative flex items-center justify-between overflow-hidden rounded-xl border px-4 py-3 transition-colors hover:border-white/30"
      style={{ borderColor: COL.border, background: COL.surface, minHeight: 76 }}
    >
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
          VIP · {count.toLocaleString('tr-TR')} işlem
        </div>
        <div className="mt-1.5 flex items-center gap-1.5 text-[14px] font-semibold" style={{ color: COL.textHi }}>
          <Crown className="h-3.5 w-3.5" style={{ color: COL.accent }} />
          Sayfaya git
        </div>
      </div>
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" style={{ color: COL.textLo }} />
    </Link>
  );
}

/* ─── "Filling up the balance" — hellcs2-style deposit shell ────────── */

interface PaymentMethod {
  id: string;
  label: string;
  sublabel?: string;
  image: string;
  badge?: { text: string; tone: 'top' | 'bonus' };
  v1Functional?: boolean;
}

const METHODS: readonly PaymentMethod[] = [
  { id: 'card',        label: 'Kart',            sublabel: 'Visa · Mastercard',          image: '/scenes/wallet-pm-card.jpg',        badge: { text: 'TOP',   tone: 'top' } },
  { id: 'crypto',      label: 'Kripto',          sublabel: 'BTC · ETH · USDT · LTC',     image: '/scenes/wallet-pm-crypto.jpg',      badge: { text: '+%16',  tone: 'bonus' } },
  { id: 'ewallet',     label: 'E-Cüzdan',        sublabel: 'Apple · Google · Skrill',    image: '/scenes/wallet-pm-ewallet.jpg' },
  { id: 'skins',       label: 'Skin ile öde',    sublabel: 'Steam envanteri',            image: '/scenes/wallet-pm-skins.jpg' },
  { id: 'giftcard',    label: 'Hediye kartı',    sublabel: 'Kinguin · Eneba',            image: '/scenes/wallet-pm-giftcard.jpg' },
  { id: 'marketplace', label: 'Marketplace',     sublabel: 'Voucher · Pulse',            image: '/scenes/wallet-pm-marketplace.jpg' },
  { id: 'regional',    label: 'Yerel ödeme',     sublabel: 'Papara · Havale · PayFix',   image: '/scenes/wallet-pm-regional.jpg' },
  { id: 'paypal',      label: 'PayPal',          sublabel: 'Online cüzdan',              image: '/scenes/wallet-pm-paypal.jpg' },
  { id: 'premium',     label: 'Premium',         sublabel: 'VIP fast-track',             image: '/scenes/wallet-pm-premium.jpg' },
];

const COUNTRIES: readonly { code: string; name: string; flag: string }[] = [
  { code: 'TR', name: 'Türkiye',         flag: '🇹🇷' },
  { code: 'US', name: 'United States',   flag: '🇺🇸' },
  { code: 'DE', name: 'Deutschland',     flag: '🇩🇪' },
  { code: 'GB', name: 'United Kingdom',  flag: '🇬🇧' },
  { code: 'FR', name: 'France',          flag: '🇫🇷' },
  { code: 'NL', name: 'Nederland',       flag: '🇳🇱' },
  { code: 'PL', name: 'Polska',          flag: '🇵🇱' },
  { code: 'BR', name: 'Brasil',          flag: '🇧🇷' },
  { code: 'ES', name: 'España',          flag: '🇪🇸' },
  { code: 'IT', name: 'Italia',          flag: '🇮🇹' },
];

const QUICK_AMOUNTS = [5, 10, 20, 50, 100, 200, 500, 1000] as const;
const BONUS_RATE = 0.10;

function FillingBalance() {
  const [country, setCountry] = useState<string>('TR');
  const [countryOpen, setCountryOpen] = useState(false);
  const [methodId, setMethodId] = useState<string>('card');
  const [amount, setAmount] = useState<number>(100);
  const [promo, setPromo] = useState<string>('bboost');
  const [promoActivated, setPromoActivated] = useState<boolean>(true);

  const bonus = useMemo(() => Math.round(amount * BONUS_RATE * (promoActivated ? 1 : 0)), [amount, promoActivated]);
  const total = amount + bonus;
  const warTags = Math.floor(amount * 5);

  const selectedCountry = COUNTRIES.find((c) => c.code === country) ?? { code: 'TR', name: 'Türkiye', flag: '🇹🇷' };

  return (
    <section className="overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      {/* Header */}
      <div className="flex items-center gap-3 border-b px-6 py-5" style={{ borderColor: COL.border }}>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: COL.accentDim }}>
          <WalletIcon className="h-4 w-4" style={{ color: COL.accent }} />
        </div>
        <h2 className="text-[18px] font-semibold tracking-tight" style={{ color: COL.textHi }}>
          Bakiye yükle
        </h2>
        <div className="ml-auto rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest" style={{
          borderColor: COL.border, color: COL.textLo,
        }}>
          Yakında
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* LEFT — country + method grid */}
        <div className="border-b px-6 py-5 lg:border-b-0 lg:border-r" style={{ borderColor: COL.border }}>
          {/* Country picker */}
          <div className="text-[11px] font-semibold" style={{ color: COL.text }}>
            Ülke seç
          </div>
          <div className="relative mt-2">
            <button
              type="button"
              onClick={() => setCountryOpen((v) => !v)}
              className="flex h-11 w-full items-center justify-between rounded-lg border px-3 text-[13px] transition-colors hover:border-white/20"
              style={{ borderColor: COL.border, background: COL.surface2, color: COL.text }}
            >
              <span className="flex items-center gap-2">
                <span className="text-[18px] leading-none">{selectedCountry.flag}</span>
                <span style={{ color: COL.textHi }}>{selectedCountry.name}</span>
                <span style={{ color: COL.textLo }}>[{selectedCountry.code}]</span>
              </span>
              <ChevronDown className="h-4 w-4" style={{ color: COL.textLo, transform: countryOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s' }} />
            </button>
            {countryOpen && (
              <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 max-h-[260px] overflow-y-auto rounded-lg border shadow-xl" style={{
                borderColor: COL.borderHi, background: COL.surface3,
              }}>
                {COUNTRIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => { setCountry(c.code); setCountryOpen(false); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-white/5"
                    style={{ color: c.code === country ? COL.accent : COL.text }}
                  >
                    <span className="text-[18px] leading-none">{c.flag}</span>
                    <span>{c.name}</span>
                    <span className="ml-auto text-[11px]" style={{ color: COL.textLo }}>[{c.code}]</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Method grid */}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {METHODS.map((m) => (
              <MethodTile
                key={m.id}
                method={m}
                active={m.id === methodId}
                onClick={() => setMethodId(m.id)}
              />
            ))}
          </div>

          <p className="mt-4 text-[10.5px]" style={{ color: COL.textXLo }}>
            Seçilen ülkede mevcut tüm ödeme yöntemleri listelenir.
          </p>
        </div>

        {/* RIGHT — promo + amount + form + summary */}
        <div className="flex flex-col gap-4 px-6 py-5">
          <PromoBanner
            value={promo}
            onChange={setPromo}
            activated={promoActivated}
            onToggle={() => setPromoActivated((v) => !v)}
          />

          <AmountPanel
            amount={amount}
            onAmountChange={setAmount}
          />

          <PaymentInfoPanel />

          <SummaryBand
            amount={amount}
            bonus={bonus}
            total={total}
            warTags={warTags}
            promoActivated={promoActivated}
          />
        </div>
      </div>
    </section>
  );
}

function MethodTile({ method, active, onClick }: { method: PaymentMethod; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative overflow-hidden rounded-xl border transition-colors hover:border-white/30"
      style={{
        borderColor: active ? COL.accent : COL.border,
        background: active ? COL.accentLo : COL.surface2,
        aspectRatio: '1 / 1',
      }}
    >
      <Image
        src={method.image}
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1024px) 33vw, 180px"
        className="object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        style={{ opacity: 0.92 }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(180deg, rgba(15,18,23,0.15) 35%, rgba(15,18,23,0.94) 100%)',
      }} />

      {method.badge && (
        <div
          className="absolute left-0 top-0 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest"
          style={{
            background: method.badge.tone === 'top' ? COL.warn : COL.accent,
            color: '#08110d',
            clipPath: 'polygon(0 0, 100% 0, calc(100% - 6px) 100%, 0 100%)',
            paddingRight: '10px',
          }}
        >
          {method.badge.text}
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-start gap-0.5 p-2.5">
        <span className="text-[12px] font-semibold leading-tight" style={{
          color: active ? COL.accent : COL.textHi,
        }}>
          {method.label}
        </span>
        {method.sublabel && (
          <span className="line-clamp-1 text-[9.5px] leading-tight" style={{ color: COL.textLo }}>
            {method.sublabel}
          </span>
        )}
      </div>
    </button>
  );
}

function PromoBanner({ value, onChange, activated, onToggle }: {
  value: string;
  onChange: (v: string) => void;
  activated: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border" style={{
      borderColor: activated ? COL.accent : COL.border,
      background: COL.surface2,
    }}>
      <Image
        src="/scenes/wallet-promo-banner.jpg"
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1280px) 100vw, 700px"
        className="object-cover"
        style={{ opacity: 0.55, objectPosition: 'left center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(15,18,23,0.6) 0%, rgba(15,18,23,0.92) 60%, rgba(15,18,23,0.95) 100%)',
      }} />
      <div className="relative z-10 grid items-center gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_220px_88px]">
        <div>
          <div className="text-[12px]" style={{ color: COL.textLo }}>
            Promo kod{' '}
            <span className="font-semibold" style={{ color: COL.textHi }}>&quot;{value || '—'}&quot;</span>
          </div>
          <div className="mt-1 text-[15px] font-semibold leading-tight" style={{ color: COL.accent }}>
            %10 yatırım bonusu
          </div>
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Promo kod"
          className="h-10 w-full rounded-md border bg-transparent px-3 text-[13px] outline-none transition-colors focus:border-white/30 placeholder:text-white/30"
          style={{
            borderColor: COL.borderHi,
            background: 'rgba(0,0,0,0.4)',
            color: COL.textHi,
          }}
        />
        <button
          type="button"
          onClick={onToggle}
          className="h-10 rounded-md border text-[12px] font-semibold uppercase tracking-widest transition-colors"
          style={{
            borderColor: activated ? COL.accent : COL.borderHi,
            background: activated ? COL.accentDim : 'rgba(0,0,0,0.4)',
            color: activated ? COL.accent : COL.text,
          }}
        >
          {activated ? 'Kaldır' : 'Uygula'}
        </button>
      </div>
    </div>
  );
}

function AmountPanel({ amount, onAmountChange }: { amount: number; onAmountChange: (n: number) => void }) {
  return (
    <div className="rounded-xl border px-4 py-4" style={{
      borderColor: COL.border, background: COL.surface2,
    }}>
      <div className="text-[11px] font-semibold" style={{ color: COL.text }}>
        Yatırım tutarı
      </div>
      <div className="mt-2 flex h-12 items-center rounded-lg border px-3" style={{
        borderColor: COL.borderHi, background: COL.surface,
      }}>
        <span className="text-[18px] font-semibold" style={{ color: COL.accent }}>$</span>
        <input
          type="number"
          inputMode="decimal"
          min={1}
          step={1}
          value={amount}
          onChange={(e) => {
            const n = Math.max(0, Math.floor(Number(e.target.value) || 0));
            onAmountChange(n);
          }}
          className="ml-2 h-full w-full bg-transparent text-[16px] font-semibold tabular-nums outline-none"
          style={{ color: COL.textHi }}
        />
      </div>

      <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
        {QUICK_AMOUNTS.map((q) => {
          const active = q === amount;
          return (
            <button
              key={q}
              type="button"
              onClick={() => onAmountChange(q)}
              className="h-9 rounded-md border text-[12px] font-semibold tabular-nums transition-colors"
              style={{
                borderColor: active ? COL.accent : COL.border,
                background: active ? COL.accentDim : COL.surface,
                color: active ? COL.accent : COL.text,
              }}
            >
              ${q}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PaymentInfoPanel() {
  return (
    <div className="rounded-xl border px-4 py-4" style={{
      borderColor: COL.border, background: COL.surface2,
    }}>
      <div className="text-[12px] font-semibold" style={{ color: COL.textHi }}>
        Ödeme bilgisi
      </div>
      <p className="mt-1 text-[11.5px] leading-relaxed" style={{ color: COL.textLo }}>
        KYC verisi (ad, soyad ve/veya telefon) paylaşmak ödeme güvenilirliğini ve onay hızını artırır.
      </p>
      <button
        type="button"
        className="mt-3 h-10 w-full rounded-md border text-[12px] font-semibold uppercase tracking-widest transition-colors hover:border-white/30"
        style={{
          borderColor: COL.borderHi,
          background: COL.surface,
          color: COL.text,
        }}
      >
        Bilgi ekle
      </button>
    </div>
  );
}

function SummaryBand({ amount, bonus, total, warTags, promoActivated }: {
  amount: number;
  bonus: number;
  total: number;
  warTags: number;
  promoActivated: boolean;
}) {
  return (
    <div className="rounded-xl border" style={{
      borderColor: COL.border, background: COL.surface2,
    }}>
      <div className="grid gap-3 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-[13px]" style={{ color: COL.textLo }}>Toplam alacaksın:</span>
            <span className="text-[22px] font-semibold tabular-nums leading-none" style={{ color: COL.accent }}>
              ${total.toFixed(2)}
            </span>
            <span className="text-[11px]" style={{ color: COL.textXLo }}>
              (${amount.toFixed(2)} + ${bonus.toFixed(2)} + {warTags.toLocaleString('tr-TR')} ⚔)
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {promoActivated && (
              <span className="rounded border px-1.5 py-0.5 text-[10px] font-semibold" style={{
                borderColor: COL.accent, background: COL.accentLo, color: COL.accent,
              }}>
                + %10 bonus
              </span>
            )}
            <span className="rounded border px-1.5 py-0.5 text-[10px] font-semibold" style={{
              borderColor: COL.warn, background: COL.warnDim, color: COL.warn,
            }}>
              + War Tags ⚔
            </span>
            <Info className="h-3 w-3" style={{ color: COL.textXLo }} />
          </div>
        </div>
        <button
          type="button"
          disabled
          className="h-12 rounded-lg px-6 text-[13px] font-bold uppercase tracking-widest transition-colors disabled:cursor-not-allowed sm:min-w-[220px]"
          style={{
            background: COL.accent,
            color: '#06241b',
            opacity: 0.85,
          }}
          title="V2'de aktif"
        >
          Yatır · ${amount.toFixed(2)}
        </button>
      </div>
    </div>
  );
}

/* ─── Withdraw teaser (Steam-only V1) ────────────────────────────────── */

function WithdrawTeaser() {
  return (
    <section className="relative overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface, minHeight: 140,
    }}>
      <Image
        src="/scenes/wallet-skin-trade.jpg"
        alt=""
        aria-hidden
        fill
        sizes="(max-width: 1280px) 100vw, 1180px"
        className="object-cover"
        style={{ opacity: 0.25, objectPosition: 'right center' }}
      />
      <div className="absolute inset-0" style={{
        background: 'linear-gradient(90deg, rgba(19,22,28,0.96) 0%, rgba(19,22,28,0.75) 55%, rgba(19,22,28,0.4) 100%)',
      }} />
      <div className="relative z-10 grid items-center gap-4 px-6 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-7">
        <div>
          <h2 className="text-[16px] font-semibold" style={{ color: COL.textHi }}>
            Çekim
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed" style={{ color: COL.text }}>
            V1&apos;de çekim yalnızca Steam skin olarak yapılır. Envanterinden skin seç, trade offer otomatik gelir.
            Kripto ve kart çekimi V2&apos;de açılacak.
          </p>
        </div>
        <Link
          href="/inventory"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-5 text-[13px] font-semibold transition-colors hover:border-white/30"
          style={{ borderColor: COL.borderHi, background: 'rgba(0,0,0,0.35)', color: COL.text }}
        >
          Envanteri aç
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}

/* ─── Transaction history ────────────────────────────────────────────── */

type HistoryFilter = 'all' | 'bets' | 'deposits' | 'withdrawals' | 'bonuses' | 'trades';

function History({ ledger }: { ledger: LedgerRow[] }) {
  const [filter, setFilter] = useState<HistoryFilter>('all');

  const filtered = useMemo(() => {
    if (filter === 'all') return ledger;
    return ledger.filter((row) => categorizeKind(row.kind).category === filter);
  }, [ledger, filter]);

  const tabs: { id: HistoryFilter; label: string }[] = [
    { id: 'all',         label: 'Tümü' },
    { id: 'bets',        label: 'Bahisler' },
    { id: 'deposits',    label: 'Yatırımlar' },
    { id: 'withdrawals', label: 'Çekimler' },
    { id: 'bonuses',     label: 'Bonuslar' },
    { id: 'trades',      label: 'Skin işlemleri' },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border" style={{
      borderColor: COL.border, background: COL.surface,
    }}>
      <div className="flex flex-col gap-3 border-b px-5 py-4 sm:flex-row sm:items-center sm:justify-between" style={{
        borderColor: COL.border,
      }}>
        <h2 className="text-[16px] font-semibold" style={{ color: COL.textHi }}>
          Geçmiş
        </h2>
        <div className="flex gap-1 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          {tabs.map((tab) => {
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className="shrink-0 rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors"
                style={{
                  background: isActive ? COL.accentDim : 'transparent',
                  color: isActive ? COL.accent : COL.textLo,
                  border: `1px solid ${isActive ? COL.accent : 'transparent'}`,
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="px-5 py-12 text-center text-[12px]" style={{ color: COL.textLo }}>
          Bu kategoride hareket yok.
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: COL.border }}>
          <div
            className="grid items-center gap-3 px-5 py-2"
            style={{
              gridTemplateColumns: 'minmax(0,1fr) 130px 130px 100px',
              borderColor: COL.border,
              background: COL.surface2,
            }}
          >
            <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              İşlem
            </span>
            <span className="text-right text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              Miktar
            </span>
            <span className="text-right text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              Bakiye
            </span>
            <span className="text-right text-[10px] font-semibold uppercase tracking-widest" style={{ color: COL.textXLo }}>
              Zaman
            </span>
          </div>

          {filtered.map((row) => {
            const cat = categorizeKind(row.kind);
            const delta = BigInt(row.delta_cc);
            const isPositive = delta > 0n;
            const isPending = row.kind === 'withdrawal_pending';
            return (
              <div
                key={row.id}
                className="grid items-center gap-3 px-5 py-3 transition-colors hover:bg-white/2"
                style={{
                  gridTemplateColumns: 'minmax(0,1fr) 130px 130px 100px',
                  borderColor: COL.border,
                }}
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium" style={{ color: COL.textHi }}>
                    {cat.label}
                  </div>
                  {isPending && (
                    <div className="mt-0.5 text-[10px]" style={{ color: COL.textLo }}>
                      Beklemede
                    </div>
                  )}
                </div>
                <span className="text-right text-[13px] font-semibold tabular-nums" style={{
                  color: isPositive ? COL.accent : COL.text,
                }}>
                  {isPositive ? '+' : ''}{formatUsd(delta)}
                </span>
                <span className="text-right text-[12px] tabular-nums" style={{ color: COL.textLo }}>
                  {formatUsd(BigInt(row.balance_after))}
                </span>
                <span className="text-right text-[11px]" style={{ color: COL.textXLo }}>
                  {relativeTime(row.created_at)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ─── Main view ──────────────────────────────────────────────────────── */

export function WalletView({ summary, ledger }: { summary: Summary; ledger: LedgerRow[] }) {
  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 pb-12 pt-4 sm:px-6">
      <BalanceStrip summary={summary} ledgerCount={ledger.length} />
      <FillingBalance />
      <WithdrawTeaser />
      <History ledger={ledger} />
    </div>
  );
}
