/**
 * Shared inbound rate-limiting for unauthenticated server functions.
 * Mirrors the in-isolate sliding-window pattern from seo-dispatch.ts.
 * Not a substitute for edge/WAF rate limiting — this is a last-resort
 * application-layer guard against email amplification and order spam.
 */

const hits = new Map<string, number[]>();

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterMs: number;
}

export function checkRateLimit(
  key: string,
  { limit = 10, windowMs = 60_000 }: { limit?: number; windowMs?: number } = {},
): RateLimitResult {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    const retryAfterMs = windowMs - (now - recent[0]);
    hits.set(key, recent);
    return { ok: false, remaining: 0, retryAfterMs };
  }
  recent.push(now);
  hits.set(key, recent);
  return { ok: true, remaining: limit - recent.length, retryAfterMs: 0 };
}

export function resetRateLimit() {
  hits.clear();
}
