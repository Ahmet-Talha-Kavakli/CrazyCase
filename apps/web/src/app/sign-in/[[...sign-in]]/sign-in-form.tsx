'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSignIn } from '@clerk/nextjs';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '../auth-layout';
import { SteamButton } from '../steam-button';
import { GoogleButton } from '../google-button';

export function SignInForm() {
  const { signIn, isLoaded, setActive } = useSignIn();
  const router = useRouter();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await signIn.create({ identifier, password });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        router.push('/');
      } else {
        setError('Giriş tamamlanamadı. Lütfen tekrar dene.');
      }
    } catch (err) {
      const message = extractClerkError(err) ?? 'Giriş başarısız. Bilgilerini kontrol et.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (!isLoaded) return;
    try {
      await signIn.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: '/sso-callback',
        redirectUrlComplete: '/',
      });
    } catch (err) {
      const message = extractClerkError(err) ?? 'Google ile giriş başlatılamadı.';
      setError(message);
    }
  }

  return (
    <AuthLayout>
      <h1
        className="mb-7 text-[28px] font-extrabold tracking-tight"
        style={{ color: 'var(--color-label-primary)' }}
      >
        Giriş yap
      </h1>

      <div className="flex flex-col gap-2.5">
        <SteamButton label="Steam ile giriş yap" />
        <GoogleButton label="Google ile devam et" onClick={handleGoogle} disabled={!isLoaded} />
      </div>

      <div className="flex items-center gap-3 py-5">
        <div className="h-px flex-1" style={{ background: 'var(--color-border-subtle)' }} />
        <span
          className="text-[10px] font-bold uppercase"
          style={{ letterSpacing: '0.14em', color: 'var(--color-label-tertiary)' }}
        >
          veya email ile
        </span>
        <div className="h-px flex-1" style={{ background: 'var(--color-border-subtle)' }} />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="identifier"
            className="text-[11px] font-semibold"
            style={{ color: 'var(--color-label-secondary)' }}
          >
            Email veya kullanıcı adı
          </label>
          <input
            id="identifier"
            type="text"
            autoComplete="username"
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="ornek@email.com"
            className="h-11 rounded-[10px] border px-3.5 text-[14px] outline-none transition-colors focus:!border-[color:var(--color-accent)]"
            style={{
              background: 'var(--color-surface-tertiary)',
              borderColor: 'var(--color-border-default)',
              color: 'var(--color-label-primary)',
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="password"
              className="text-[11px] font-semibold"
              style={{ color: 'var(--color-label-secondary)' }}
            >
              Şifre
            </label>
            <Link
              href="/forgot-password"
              className="text-[11px] font-semibold transition-colors hover:underline"
              style={{ color: 'var(--color-accent)' }}
            >
              Unuttum
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="h-11 w-full rounded-[10px] border px-3.5 pr-10 text-[14px] outline-none transition-colors focus:!border-[color:var(--color-accent)]"
              style={{
                background: 'var(--color-surface-tertiary)',
                borderColor: 'var(--color-border-default)',
                color: 'var(--color-label-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
              className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-[6px] transition-colors hover:bg-[color:var(--color-surface-secondary)]"
              style={{ color: 'var(--color-label-tertiary)' }}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </div>

        <div id="clerk-captcha" />

        {error !== null && (
          <div
            className="rounded-[8px] border px-3 py-2 text-[12px] font-medium"
            style={{
              background: 'rgba(220,38,38,0.08)',
              borderColor: 'rgba(220,38,38,0.25)',
              color: 'var(--color-loss)',
            }}
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !isLoaded}
          className="mt-1 flex h-11 items-center justify-center gap-2 rounded-[12px] text-[14px] font-extrabold text-white transition-all active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
          style={{
            background: 'linear-gradient(135deg, #22a06b 0%, #16a34a 50%, #15803d 100%)',
            letterSpacing: '0.04em',
            boxShadow: '0 6px 18px rgba(22,163,74,0.35), 0 0 0 1px rgba(22,163,74,0.40) inset',
          }}
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Giriş yapılıyor…</span>
            </>
          ) : (
            'Giriş yap'
          )}
        </button>
      </form>

      <div
        className="mt-6 text-center text-[13px]"
        style={{ color: 'var(--color-label-secondary)' }}
      >
        Hesabın yok mu?{' '}
        <Link
          href="/sign-up"
          className="font-semibold transition-colors hover:underline"
          style={{ color: 'var(--color-accent)' }}
        >
          Kayıt ol
        </Link>
      </div>
    </AuthLayout>
  );
}

function extractClerkError(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) return null;
  const e = err as { errors?: { message?: string; longMessage?: string }[] };
  if (!Array.isArray(e.errors) || e.errors.length === 0) return null;
  return e.errors[0]?.longMessage ?? e.errors[0]?.message ?? null;
}
