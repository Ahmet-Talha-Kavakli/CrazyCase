import type { Metadata, Viewport } from 'next';
import { Sora } from 'next/font/google';
import { ChatSidebar, Footer, LiveDropsTicker, Toaster, TopNav } from '@/components/layout';
import './globals.css';

const sora = Sora({
  subsets: ['latin'],
  variable: '--font-sora',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'CrazyCase', template: '%s · CrazyCase' },
  description: 'CS2 skin trading platform — Provably Fair, açık-kaynak verifier, 19 oyun modu.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={sora.variable}>
      <body className="flex min-h-screen flex-col bg-[color:var(--color-surface-primary)]">
        <TopNav />
        <LiveDropsTicker />
        <main className="flex-1">{children}</main>
        <Footer />
        <ChatSidebar />
        <Toaster />
      </body>
    </html>
  );
}
