import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  experimental: {
    typedRoutes: true,
  },
  transpilePackages: [
    '@crazycase/auth',
    '@crazycase/core',
    '@crazycase/db',
    '@crazycase/i18n',
    '@crazycase/provably-fair',
    '@crazycase/ui',
    '@crazycase/wallet',
  ],
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'cdn.crazycase.com' },
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: 'img.clerk.com' },
    ],
  },
};

export default config;
