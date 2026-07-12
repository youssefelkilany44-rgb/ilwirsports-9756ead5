/**
 * Pure helpers for session capacity math.
 *
 * Centralised so the PremiumSessionCard, server-side renderers, and unit
 * tests all agree on edge-case behaviour (full, waitlist-open, oversold,
 * capacity changed below the joined count, missing/invalid capacity).
 */

export type CapacityInput = {
  /** Configured max players. `null`/`0`/negative => uncapped (open). */
  capacity: number | null | undefined;
  /** Live joined count from the DB. `null` => still loading. */
  joinedCount: number | null | undefined;
};

export type CapacityState = {
  /** Whether `capacity` is a positive number we can do math with. */
  hasCapacity: boolean;
  /** Sanitised total capacity (0 when uncapped or invalid). */
  total: number;
  /** Raw joined count (clamped to >=0; 0 when null). */
  rawTaken: number;
  /** Joined count clamped to `total` so the bar never overflows. */
  taken: number;
  /** Spots left, clamped to >=0. */
  remaining: number;
  /** Fill percent in [0, 100]. */
  pct: number;
  /** True when capacity is set and remaining === 0. */
  full: boolean;
  /** True when not full and >=70% filled. */
  almostFull: boolean;
  /** True when raw joined count exceeds capacity. */
  oversold: boolean;
  /** Number of joins beyond capacity (>=0). */
  oversoldBy: number;
};

export function computeCapacity({ capacity, joinedCount }: CapacityInput): CapacityState {
  const hasCapacity = typeof capacity === "number" && Number.isFinite(capacity) && capacity > 0;
  const total = hasCapacity ? Math.floor(capacity as number) : 0;

  const rawTakenSafe =
    typeof joinedCount === "number" && Number.isFinite(joinedCount) && joinedCount > 0
      ? Math.floor(joinedCount)
      : 0;

  const taken = total > 0 ? Math.min(rawTakenSafe, total) : rawTakenSafe;
  const remaining = total > 0 ? Math.max(0, total - taken) : 0;
  const pct = total > 0 ? Math.min(100, (taken / total) * 100) : 0;
  const full = total > 0 && remaining === 0;
  const almostFull = !full && pct >= 70;
  const oversold = total > 0 && rawTakenSafe > total;
  const oversoldBy = oversold ? rawTakenSafe - total : 0;

  return {
    hasCapacity,
    total,
    rawTaken: rawTakenSafe,
    taken,
    remaining,
    pct,
    full,
    almostFull,
    oversold,
    oversoldBy,
  };
}

/**
 * Backoff schedule (ms) for re-subscribing to the realtime channel after
 * CHANNEL_ERROR / TIMED_OUT / CLOSED. Capped so we keep retrying forever
 * but never hammer the server.
 */
export const CAPACITY_RETRY_BACKOFF_MS = [1000, 2000, 5000, 10000, 20000, 30000] as const;

export function nextBackoffMs(attempt: number): number {
  const i = Math.max(0, Math.min(attempt, CAPACITY_RETRY_BACKOFF_MS.length - 1));
  return CAPACITY_RETRY_BACKOFF_MS[i];
}
