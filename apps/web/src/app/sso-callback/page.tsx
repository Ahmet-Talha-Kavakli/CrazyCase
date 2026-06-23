'use client';

import { AuthenticateWithRedirectCallback } from '@clerk/nextjs';
import { Loader2 } from 'lucide-react';

export default function SSOCallbackPage() {
  return (
    <div
      className="flex min-h-[calc(100vh-180px)] flex-col items-center justify-center gap-3"
      style={{ background: 'var(--color-surface-page)' }}
    >
      <Loader2 className="size-6 animate-spin" style={{ color: 'var(--color-accent)' }} />
      <p className="text-[13px] font-semibold" style={{ color: 'var(--color-label-secondary)' }}>
        Giriş tamamlanıyor…
      </p>
      <AuthenticateWithRedirectCallback />
    </div>
  );
}
