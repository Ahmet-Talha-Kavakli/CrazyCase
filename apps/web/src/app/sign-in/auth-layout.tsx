'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Box } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

export function AuthLayout({ children }: Props) {
  return (
    <div className="grid h-[calc(100vh-180px)] w-full grid-cols-1 lg:grid-cols-2">
      {/* Sol — görsel (her zaman tam viewport yüksekliği, form uzunluğundan bağımsız) */}
      <div className="relative hidden h-full overflow-hidden lg:block">
        <Image
          src="/auth-hero.jpg"
          alt=""
          fill
          priority
          sizes="50vw"
          className="object-cover"
        />
        {/* Hafif koyulaştırma — okunabilirlik için */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(5,13,9,0.10) 0%, rgba(5,13,9,0.35) 100%)',
          }}
          aria-hidden
        />

        {/* Sol üst — logo */}
        <Link
          href="/"
          className="absolute left-8 top-8 z-10 flex items-center gap-2 text-[22px] font-semibold tracking-tight"
        >
          <Box className="h-6 w-6 text-[color:var(--color-accent)]" aria-hidden />
          <span className="text-white">Crazy</span>
          <span style={{ color: 'var(--color-accent)' }}>Case</span>
        </Link>

        {/* Sol alt — tek cümle */}
        <div className="absolute bottom-8 left-8 right-8 z-10">
          <p
            className="text-[15px] font-medium"
            style={{ color: 'rgba(255,255,255,0.78)' }}
          >
            CS2 skin trading platform.
          </p>
        </div>
      </div>

      {/* Sağ — form (form uzun olursa scroll, görsel kayar değil) */}
      <div
        className="flex h-full w-full flex-col items-center justify-center overflow-y-auto px-4 py-10 sm:px-8"
        style={{ background: 'var(--color-surface-page)' }}
      >
        {/* Mobilde brand görünür */}
        <Link
          href="/"
          className="mb-8 flex items-center gap-2 text-[22px] font-semibold tracking-tight lg:hidden"
        >
          <Box className="h-6 w-6 text-[color:var(--color-accent)]" aria-hidden />
          <span style={{ color: 'var(--color-label-primary)' }}>Crazy</span>
          <span style={{ color: 'var(--color-accent)' }}>Case</span>
        </Link>

        <div className="w-full max-w-[400px]">{children}</div>
      </div>
    </div>
  );
}
