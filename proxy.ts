import { clerkMiddleware } from '@clerk/nextjs/server';

// This only attaches the session. Each API route checks access itself, in
// lib/server/guard.ts, so a mistake in the matcher below can't open a route.
export default clerkMiddleware();

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
