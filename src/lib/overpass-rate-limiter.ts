/**
 * Worker-safe Overpass request-start spacing.
 *
 * The only state carried between requests is a numeric next-start timestamp.
 * Never retain a Promise/fetch/Response/stream across Cloudflare requests:
 * with handle_cross_request_promise_resolution, those I/O promises cannot
 * settle in a later request's context.
 *
 * This is a best-effort per-isolate burst governor, NOT a distributed lock
 * or a guarantee of only one in-flight request across Workers. The persistent
 * DB cache and upstream per-request timeouts remain the source of resilience.
 */
export const OVERPASS_CAPACITY_ERROR = "overpass_request_capacity_exceeded";
/** A dropped burst must not poison the resolved-value negative cache. */
export function isOverpassCapacityExceeded(error: unknown): boolean {
  return error instanceof Error && error.message === OVERPASS_CAPACITY_ERROR;
}

export function createOverpassRateLimiter({
  intervalMs = 1_500,
  maxWaitMs = 3_000,
}: { intervalMs?: number; maxWaitMs?: number } = {}) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0 ||
      !Number.isFinite(maxWaitMs) || maxWaitMs < 0) {
    throw new Error("Invalid Overpass rate-limit configuration");
  }
  let nextStartAt = 0;

  return {
    /** Reserve a start slot; return milliseconds to wait, or null if saturated. */
    reserve(now = Date.now()): number | null {
      if (!Number.isFinite(now)) return null;
      const slot = Math.max(now, nextStartAt);
      const wait = slot - now;
      // Never let a burst grow an unbounded queue of suspended requests.
      if (wait > maxWaitMs) return null;
      nextStartAt = slot + intervalMs;
      return wait;
    },
  };
}
export const overpassRateLimiter = createOverpassRateLimiter();
