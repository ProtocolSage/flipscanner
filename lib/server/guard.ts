import 'server-only';
import { auth, clerkClient } from '@clerk/nextjs/server';
import { serverConfig } from './config';
import { UserFacingError } from './errors';

const EMAIL_CACHE_MS = 10 * 60_000;
const emailCache = new Map<string, { email: string; at: number }>();

async function verifiedEmail(userId: string): Promise<string> {
  const cached = emailCache.get(userId);
  if (cached && Date.now() - cached.at < EMAIL_CACHE_MS) return cached.email;
  const client = await clerkClient();
  const { primaryEmailAddress } = await client.users.getUser(userId);
  const email =
    primaryEmailAddress?.verification?.status === 'verified'
      ? primaryEmailAddress.emailAddress.toLowerCase()
      : '';
  emailCache.set(userId, { email, at: Date.now() });
  return email;
}

/** Every route that spends money calls this first. Returns the user's id. */
export async function requireUser(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new UserFacingError('signed_out', 'Sign in to scan.');

  const { allowedEmails } = serverConfig();
  if (allowedEmails.length > 0 && !allowedEmails.includes(await verifiedEmail(userId))) {
    throw new UserFacingError('not_allowed', 'This account is not on the list for this app.');
  }
  return userId;
}
