import type { Metadata, Viewport } from 'next';
import { Sora } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { Footer, Toaster } from '@/components/layout';
import { GlobalInventorySidebar } from '@/components/layout/global-inventory-sidebar';
import { SideNav } from '@/components/layout/side-nav';
import './globals.css';

// Sora — single global font, used everywhere. The contracts page set this
// as the canonical look, so we promoted it to the site-wide default. All
// legacy variables (--font-inter / --font-outfit / --font-display) now
// resolve to the same Sora face so any existing CSS keeps working.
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

// Root layout — top-level shell for every route.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html
        lang="tr"
        className={sora.variable}
        style={{
          // Legacy aliases — anything still referencing these variables
          // resolves to Sora through this single mapping.
          ['--font-inter' as string]: `var(${sora.variable})`,
          ['--font-outfit' as string]: `var(${sora.variable})`,
          ['--font-display' as string]: `var(${sora.variable})`,
        }}
      >
        <body
          className="flex min-h-screen flex-col bg-[color:var(--color-surface-page)] transition-[padding] duration-300"
          style={{ paddingRight: 'var(--cc-nav-w, 0px)', transitionTimingFunction: 'cubic-bezier(0.22,1,0.36,1)' }}
        >
          <div className="flex flex-1">
            <GlobalInventorySidebar />
            <main className="min-w-0 flex-1">{children}</main>
          </div>
          <Footer />
          <SideNav />
          <Toaster />
        </body>
      </html>
    </ClerkProvider>
  );
}
