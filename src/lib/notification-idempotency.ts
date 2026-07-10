/**
 * Notification send idempotency + retry + rate-limit helpers.
 *
 * Thin MVP:
 * - `makeIdempotencyKey(parts)` — deterministic key so the same logical send
 *   can be safely retried without duplicating delivery.
 * - `sendWithRetry(fn, opts)` — exponential backoff up to `maxAttempts` on
 *   thrown errors; returns the first success.
 * - `RateLimiter` — in-memory sliding window (per-process). Suitable for
 *   push-dispatch loops running inside a single server function; not a
 *   distributed limiter. Persistent limits should query
 *   `push_dispatch_attempts` for the target token/user.
 *
 * No DB writes here — callers should still record their own audit trail
 * (push_dispatch_attempts / notification_history) using the returned
 * idempotency key so dedupe can be enforced at the storage layer.
 */

export function makeIdempotencyKey(parts: Array<string | number | null | undefined>): string {
  const clean = parts.map((p) => (p == null ? "" : String(p))).join("|");
  // FNV-1a 32-bit — stable, dependency-free.
  let h = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return `notif_${h.toString(16).padStart(8, "0")}_${clean.length}`;
}

export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  onAttempt?: (attempt: number, err: unknown) => void;
}

export async function sendWithRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const max = Math.max(1, opts.maxAttempts ?? 3);
  const base = Math.max(50, opts.baseDelayMs ?? 250);
  let lastErr: unknown;
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      opts.onAttempt?.(attempt, err);
      if (attempt === max) break;
      const wait = base * 2 ** (attempt - 1) + Math.floor(Math.random() * 100);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/**
 * In-process sliding-window rate limiter. Buckets are keyed by an arbitrary
 * string (typically `user_id` or `token`).
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly maxHits: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    const arr = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    if (arr.length >= this.maxHits) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    return true;
  }

  reset(key?: string) {
    if (key) this.hits.delete(key);
    else this.hits.clear();
  }
}

// Default limiter: max 5 pushes per user per minute — tune per call site.
export const defaultPushLimiter = new RateLimiter(5, 60_000);
