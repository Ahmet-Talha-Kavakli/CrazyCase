'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSignUp } from '@clerk/nextjs';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { AuthLayout } from '../../sign-in/auth-layout';
import { SteamButton } from '../../sign-in/steam-button';
import { GoogleButton } from '../../sign-in/google-button';

type Step = 'details' | 'verify';

export function SignUpForm() {
  const { signUp, isLoaded, setActive } = useSignUp();
  const router = useRouter();

  const [step, setStep] = useState<Step>('details');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDetailsSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || submitting) return;
    setError(null);

    if (password.length < 8) {
      setError('Şifre en az 8 karakter olmalı.');
      return;
    }

    setSubmitting(true);
    try {
      await signUp.create({
        emailAddress: email,
        password,
        username: username !== '' ? username : undefined,
      });
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setStep('verify');
    } catch (err) {
      const message = extractClerkError(err) ?? 'Kayıt başlatılamadı.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      if (result.status === 'complete') {
        await setActive({ session: result.createdSessionId });
        router.push('/');
      } else {
        setError('Doğrulama tamamlanamadı. Kodu tekrar dene.');
      }
    } catch (err) {
      const message = extractClerkError(err) ?? 'Kod yanlış veya süresi dolmuş.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (!isLoaded) return;
    try {
      await signUp.authenticateWithRedirect({
        strategy: 'oauth_google',
        redirectUrl: '/sso-callback',
        redirectUrlComplete: '/',
      });
    } catch (err) {
      const message = extractClerkError(err) ?? 'Google ile kayıt başlatılamadı.';
      setError(message);
    }
  }

  async function handleResend() {
    if (!isLoaded) return;
    setError(null);
    try {
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
    } catch (err) {
      const message = extractClerkError(err) ?? 'Kod yeniden gönderilemedi.';
      setError(message);
    }
  }

  return (
    <AuthLayout>
      {step === 'details' && (
        <>
          <h1
            className="mb-7 text-[28px] font-extrabold tracking-tight"
            style={{ color: 'var(--color-label-primary)' }}
          >
            Hesap oluştur
          </h1>

          {/* Bonus banner */}
          <div
            className="mb-5 flex items-center justify-between rounded-[12px] border px-4 py-3 text-[12px] font-semibold"
            style={{
              background: 'linear-gradient(90deg, rgba(34,160,107,0.12), rgba(34,160,107,0.04))',
              borderColor: 'rgba(34,160,107,0.30)',
              color: 'var(--color-accent)',
            }}
          >
            <span className="flex items-center gap-2">
              <span>🎁</span>
              <span>Hoş geldin bonusu</span>
            </span>
            <span className="tabular-nums">$10,000.00 free play</span>
          </div>

          <div className="flex flex-col gap-2.5">
            <SteamButton label="Steam ile kayıt ol" />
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

          <form onSubmit={handleDetailsSubmit} className="flex flex-col gap-3">
            <Field
              id="email"
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="ornek@email.com"
              value={email}
              onChange={setEmail}
              required
            />
            <Field
              id="username"
              label="Kullanıcı adı"
              hint="opsiyonel"
              type="text"
              autoComplete="username"
              placeholder="kullaniciadi"
              value={username}
              onChange={setUsername}
            />
            <PasswordField
              id="password"
              label="Şifre"
              hint="en az 8 karakter"
              value={password}
              onChange={setPassword}
              showPassword={showPassword}
              onToggleShow={() => setShowPassword((v) => !v)}
            />

            <div id="clerk-captcha" />

            {error !== null && <ErrorBox message={error} />}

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
                  <span>Hesap oluşturuluyor…</span>
                </>
              ) : (
                'Hesap oluştur'
              )}
            </button>

            <p
              className="px-1 pt-2 text-center text-[11px] leading-relaxed"
              style={{ color: 'var(--color-label-tertiary)' }}
            >
              Kayıt olarak{' '}
              <Link href="/terms" className="underline hover:!text-[color:var(--color-label-secondary)]">
                Kullanım Koşullarını
              </Link>{' '}
              ve{' '}
              <Link href="/privacy" className="underline hover:!text-[color:var(--color-label-secondary)]">
                Gizlilik Politikasını
              </Link>{' '}
              kabul etmiş olursun.
            </p>
          </form>
        </>
      )}

      {step === 'verify' && (
        <>
          <div className="mb-7">
            <h1
              className="text-[28px] font-extrabold tracking-tight"
              style={{ color: 'var(--color-label-primary)' }}
            >
              Email doğrulama
            </h1>
            <p className="mt-1 text-[14px]" style={{ color: 'var(--color-label-secondary)' }}>
              Kodu {' '}
              <span style={{ color: 'var(--color-label-primary)', fontWeight: 600 }}>{email}</span>
              {' '} adresine gönderdik.
            </p>
          </div>

          <form onSubmit={handleVerifySubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="code"
                className="text-[11px] font-semibold"
                style={{ color: 'var(--color-label-secondary)' }}
              >
                Doğrulama kodu
              </label>
              <input
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="h-14 rounded-[10px] border text-center text-[24px] font-bold tracking-[0.5em] outline-none transition-colors tabular-nums focus:!border-[color:var(--color-accent)]"
                style={{
                  background: 'var(--color-surface-tertiary)',
                  borderColor: 'var(--color-border-default)',
                  color: 'var(--color-label-primary)',
                }}
              />
            </div>

            {error !== null && <ErrorBox message={error} />}

            <button
              type="submit"
              disabled={submitting || code.length !== 6}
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
                  <span>Doğrulanıyor…</span>
                </>
              ) : (
                'Hesabı oluştur'
              )}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => { setStep('details'); setError(null); setCode(''); }}
                className="text-[12px] font-semibold transition-colors hover:underline"
                style={{ color: 'var(--color-label-tertiary)' }}
              >
                ← Geri dön
              </button>
              <button
                type="button"
                onClick={handleResend}
                className="text-[12px] font-semibold transition-colors hover:underline"
                style={{ color: 'var(--color-accent)' }}
              >
                Kodu yeniden gönder
              </button>
            </div>
          </form>
        </>
      )}

      <div
        className="mt-6 text-center text-[13px]"
        style={{ color: 'var(--color-label-secondary)' }}
      >
        Zaten hesabın var mı?{' '}
        <Link
          href="/sign-in"
          className="font-semibold transition-colors hover:underline"
          style={{ color: 'var(--color-accent)' }}
        >
          Giriş yap
        </Link>
      </div>
    </AuthLayout>
  );
}

function Field({
  id, label, hint, type, autoComplete, placeholder, value, onChange, required = false,
}: {
  id: string; label: string; hint?: string; type: string;
  autoComplete: string; placeholder: string;
  value: string; onChange: (v: string) => void; required?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[11px] font-semibold" style={{ color: 'var(--color-label-secondary)' }}>
          {label}
        </label>
        {hint !== undefined && (
          <span className="text-[10px]" style={{ color: 'var(--color-label-tertiary)' }}>
            {hint}
          </span>
        )}
      </div>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-11 rounded-[10px] border px-3.5 text-[14px] outline-none transition-colors focus:!border-[color:var(--color-accent)]"
        style={{
          background: 'var(--color-surface-tertiary)',
          borderColor: 'var(--color-border-default)',
          color: 'var(--color-label-primary)',
        }}
      />
    </div>
  );
}

function PasswordField({
  id, label, hint, value, onChange, showPassword, onToggleShow,
}: {
  id: string; label: string; hint?: string;
  value: string; onChange: (v: string) => void;
  showPassword: boolean; onToggleShow: () => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[11px] font-semibold" style={{ color: 'var(--color-label-secondary)' }}>
          {label}
        </label>
        {hint !== undefined && (
          <span className="text-[10px]" style={{ color: 'var(--color-label-tertiary)' }}>
            {hint}
          </span>
        )}
      </div>
      <div className="relative">
        <input
          id={id}
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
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
          onClick={onToggleShow}
          aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
          className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-[6px] transition-colors hover:bg-[color:var(--color-surface-secondary)]"
          style={{ color: 'var(--color-label-tertiary)' }}
        >
          {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div
      className="rounded-[8px] border px-3 py-2 text-[12px] font-medium"
      style={{
        background: 'rgba(220,38,38,0.08)',
        borderColor: 'rgba(220,38,38,0.25)',
        color: 'var(--color-loss)',
      }}
    >
      {message}
    </div>
  );
}

function extractClerkError(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) return null;
  const e = err as { errors?: { message?: string; longMessage?: string }[] };
  if (!Array.isArray(e.errors) || e.errors.length === 0) return null;
  return e.errors[0]?.longMessage ?? e.errors[0]?.message ?? null;
}
