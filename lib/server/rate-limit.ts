import 'server-only';

const MINUTE = 60_000;
export const PER_MINUTE = MINUTE;
export const PER_DAY = 24 * 60 * MINUTE;

export interface Limit {
  windowMs: number;
  max: number;
}

/**
 * Sliding-window limiter held in memory. Each running server instance keeps its
 * own count, so this stops runaway loops and casual abuse, not a determined
 * attacker. The hard ceiling is the spending limit on the xAI account.
 */
export function createLimiter() {
  const hits = new Map<string, number[]>();

  return function allow(key: string, limits: Limit[], now = Date.now()): boolean {
    const longest = Math.max(...limits.map((l) => l.windowMs));
    const recent = (hits.get(key) ?? []).filter((t) => now - t < longest);
    const blocked = limits.some(
      ({ windowMs, max }) => recent.filter((t) => now - t < windowMs).length >= max
    );
    if (!blocked) recent.push(now);
    hits.set(key, recent);
    return !blocked;
  };
}
