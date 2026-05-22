import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    '@crazycase/auth',
    '@crazycase/core',
    '@crazycase/db',
    '@crazycase/game-case-opening',
    '@crazycase/game-coinflip',
    '@crazycase/game-contracts',
    '@crazycase/game-crash',
    '@crazycase/game-crash-plus',
    '@crazycase/game-dice',
    '@crazycase/game-lava',
    '@crazycase/game-mines',
    '@crazycase/game-plinko',
    '@crazycase/game-roulette',
    '@crazycase/game-slot',
    '@crazycase/game-tower',
    '@crazycase/game-upgrader',
    '@crazycase/game-wheel',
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
      { protocol: 'https', hostname: 'community.akamai.steamstatic.com' },
      { protocol: 'https', hostname: 'community.cloudflare.steamstatic.com' },
      { protocol: 'https', hostname: 'community.fastly.steamstatic.com' },
      { protocol: 'https', hostname: 'steamcommunity-a.akamaihd.net' },
    ],
  },
};

export default config;
