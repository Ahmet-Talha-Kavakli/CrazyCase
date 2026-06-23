import { clerkMiddleware } from '@clerk/nextjs/server';

// Clerk session enrichment on every request. We do NOT force protection at the
// middleware layer — public marketing pages and the verifier should stay open.
// Per-route auth checks happen in server components / route handlers.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and static assets, but always run for API routes.
    '/((?!_next|.*\\..*).*)',
    '/(api|trpc)(.*)',
  ],
};
