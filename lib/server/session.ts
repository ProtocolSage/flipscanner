import 'server-only';
import { createHash, createHmac, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { serverConfig } from './config';
import { UserFacingError } from './errors';

const COOKIE = 'flipscanner_session';
const LIFETIME_S = 180 * 24 * 60 * 60;
export const MIN_CODE_LENGTH = 8;

/**
 * The signing key is derived from the access code, so there is one secret to
 * set, and changing the code signs every device out. scrypt makes guessing the
 * code from a stolen cookie slow.
 */
let derived: { code: string; key: Buffer } | null = null;
function signingKey(code: string): Buffer {
  if (derived?.code !== code) derived = { code, key: scryptSync(code, 'flipscanner/session/v1', 32) };
  return derived.key;
}

function accessCode(): string {
  const { accessCode: code } = serverConfig();
  if (code.length < MIN_CODE_LENGTH) {
    throw new UserFacingError(
      'not_configured',
      `The server needs an ACCESS_CODE of at least ${MIN_CODE_LENGTH} characters.`
    );
  }
  return code;
}

const mac = (payload: string, code: string) =>
  createHmac('sha256', signingKey(code)).update(payload).digest('base64url');

/** Compares hashes, so neither the time taken nor the length gives anything away. */
function sameSecret(a: string, b: string): boolean {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export function createToken(code: string, now = Date.now()): string {
  const payload = `${now + LIFETIME_S * 1000}.${randomUUID()}`;
  return `${payload}.${mac(payload, code)}`;
}

/** Returns the session's id, or null if the token is forged, altered or expired. */
export function readToken(token: string | undefined, code: string, now = Date.now()): string | null {
  const [expires, id, signature, ...rest] = token?.split('.') ?? [];
  if (!expires || !id || !signature || rest.length > 0) return null;
  if (!sameSecret(signature, mac(`${expires}.${id}`, code))) return null;
  return Number(expires) > now ? id : null;
}

export async function openSession(attempt: string): Promise<boolean> {
  const code = accessCode();
  if (!sameSecret(attempt.trim(), code)) return false;
  (await cookies()).set(COOKIE, createToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: LIFETIME_S,
  });
  return true;
}

export async function closeSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** For deciding what to draw. Never use it to protect anything. */
export async function hasSession(): Promise<boolean> {
  const { accessCode: code } = serverConfig();
  const token = (await cookies()).get(COOKIE)?.value;
  return code.length >= MIN_CODE_LENGTH && readToken(token, code) !== null;
}

/** Every route that spends money calls this first. Returns the session's id. */
export async function requireSession(): Promise<string> {
  const id = readToken((await cookies()).get(COOKIE)?.value, accessCode());
  if (!id) throw new UserFacingError('locked', 'Enter the access code to scan.');
  return id;
}
