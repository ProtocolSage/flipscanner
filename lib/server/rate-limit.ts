import 'server-only';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * Sliding-window limiter held in memory. Each running server instance keeps its
 * own count, so this stops runaway loops and casual abuse, not a determined
 * attacker. The hard ceiling is the spending limit on the xAI account.
 */
export function createLimiter(perMinute: number) {
  const hits = new Map<string, number[]>();

  return function allow(key: string, perDay: number, now = Date.now()): boolean {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < DAY);
    const lastMinute = recent.filter((t) => now - t < MINUTE).length;
    if (recent.length >= perDay || lastMinute >= perMinute) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}
