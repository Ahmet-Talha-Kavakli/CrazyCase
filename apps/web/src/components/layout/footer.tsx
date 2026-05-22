import Link from 'next/link';
import { Github, ShieldCheck } from 'lucide-react';
import { Text } from '@/components/ui/typography';

const FOOTER_LINKS: { heading: string; links: { label: string; href: string; external?: boolean }[] }[] = [
  {
    heading: 'Platform',
    links: [
      { label: 'Tüm oyunlar', href: '/games/case-opening' },
      { label: 'Envanter', href: '/inventory' },
      { label: 'Liderlik tablosu', href: '/leaderboards' },
    ],
  },
  {
    heading: 'Provably Fair',
    links: [
      { label: 'Nasıl çalışır', href: '/provably-fair' },
      { label: 'Round doğrula', href: '/verify' },
      { label: 'Open-source verifier', href: 'https://github.com/crazycase/verifier', external: true },
    ],
  },
  {
    heading: 'Destek',
    links: [
      { label: 'Yardım merkezi', href: '/support' },
      { label: 'İletişim', href: '/support/contact' },
      { label: 'Sorumlu oynama', href: '/responsible' },
    ],
  },
  {
    heading: 'Yasal',
    links: [
      { label: 'Kullanım koşulları', href: '/legal/terms' },
      { label: 'Gizlilik', href: '/legal/privacy' },
      { label: 'Çerezler', href: '/legal/cookies' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {FOOTER_LINKS.map((col) => (
            <div key={col.heading}>
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
                {col.heading}
              </h4>
              <ul className="mt-3 space-y-2">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      target={link.external ? '_blank' : undefined}
                      rel={link.external ? 'noreferrer' : undefined}
                      className="text-[13px] text-[color:var(--color-label-secondary)] transition hover:text-[color:var(--color-label-primary)]"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-[color:var(--color-separator)] pt-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Link href="/" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight">
              <span className="text-[color:var(--color-label-primary)]">Crazy</span>
              <span className="text-[color:var(--color-accent)]">Case</span>
            </Link>
            <Text variant="caption" as="span">
              © {new Date().getFullYear()} · CS2 skin trading platform
            </Text>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/provably-fair"
              className="inline-flex items-center gap-1.5 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2.5 py-1 text-[11px] text-[color:var(--color-label-secondary)] transition hover:text-[color:var(--color-label-primary)]"
            >
              <ShieldCheck className="h-3 w-3 text-[color:var(--color-accent)]" aria-hidden />
              Provably Fair
            </Link>
            <Link
              href="https://github.com/crazycase/verifier"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-2.5 py-1 text-[11px] text-[color:var(--color-label-secondary)] transition hover:text-[color:var(--color-label-primary)]"
            >
              <Github className="h-3 w-3" aria-hidden />
              Open Source
            </Link>
          </div>
        </div>

        <div className="mt-8 rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-4 text-[12px] leading-relaxed text-[color:var(--color-label-tertiary)]">
          CrazyCase bir skin trading platformudur. Kullanıcı dijital itemleri (CS2 skinleri) takas
          eder; gerçek para ile direkt kumar oynanmaz. 18 yaşından küçükler kullanamaz. Aşırı vakit
          harcadığını düşünüyorsan{' '}
          <Link href="/responsible" className="underline">
            sorumlu oynama araçlarına
          </Link>{' '}
          göz at.
        </div>
      </div>
    </footer>
  );
}
