import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl font-bold text-[color:var(--color-label-primary)]">404</h1>
      <p className="mt-2 text-[color:var(--color-label-secondary)]">Sayfa bulunamadı.</p>
      <Link
        href="/"
        className="mt-6 rounded-[--radius-sm] bg-[color:var(--color-accent)] px-4 py-2 text-white"
      >
        Ana sayfaya dön
      </Link>
    </main>
  );
}
