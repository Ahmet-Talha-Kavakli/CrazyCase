# CrazyCase

CS2 skin trading platform.

## Stack

- **UI:** Next.js 15 (App Router) on Vercel
- **Realtime:** Cloudflare Workers + Durable Objects
- **DB + Auth backend:** Supabase (Frankfurt)
- **Auth UI:** Clerk + Steam OpenID 2.0 link flow
- **Skin CDN:** Cloudflare R2
- **AI:** Fal.ai (avatars, seasonal case art, marketing batch)
- **Email:** Resend
- **Design:** shadcn/ui + Apple HIG tokens, Sora font, Lucide icons

## Getting started

```bash
pnpm install
pnpm dev
```

## Workspace

- `apps/web` — Next.js application
- `apps/workers` — Cloudflare Workers (Durable Objects for game rooms)
- `packages/core` — `GameEngine` abstraction and shared types
- `packages/provably-fair` — Provably Fair primitives (HMAC-SHA256) + per-game outcome mappers
- `packages/games/*` — 19 game implementations
- `packages/ui` — shared UI components (shadcn + Apple HIG tokens)
- `packages/db` — Supabase schema + generated types
- `packages/auth` — Clerk + Steam OpenID adapter
- `packages/wallet` — CC (CrazyCoin) wallet logic
- `packages/skin-supplier` — Skin supplier adapter pattern
- `packages/ai` — Fal.ai integration
- `packages/i18n` — TR + EN translations
- `packages/config` — shared tsconfig and lint config
- `verifier` — standalone open-source Provably Fair verifier (published as `@crazycase/verifier`)
