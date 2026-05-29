import { isAuthLapsed, markAuthLapse } from "@/lib/auth-lapse";
import { isAuthError } from "@/lib/query-client";
import { reportClientError } from "@/lib/error-reporter";

export type AuthFallbackReason = "lapsed" | "auth-error" | "empty";

type LogExtra = Record<string, unknown>;

// In-memory counters — handy for tests and quick debugging in DevTools.
const counters = new Map<string, number>();
function bump(key: string) {
  counters.set(key, (counters.get(key) ?? 0) + 1);
}
export function getAuthFallbackCounters() {
  return Object.fromEntries(counters);
}
export function __resetAuthFallbackCountersForTests() {
  counters.clear();
}

/**
 * Structured log for an auth-fallback event. Tracks:
 *  - which call site / queryKey triggered it (`label`)
 *  - whether the fallback was used because auth was lapsed, the server
 *    returned a 401/403, or the server returned an empty payload.
 *
 * Always logs to console (so it shows up in dev + worker logs) and forwards
 * to the central client-error pipeline in the browser so we can correlate
 * with real user sessions.
 */
export function logAuthFallback(
  label: string,
  reason: AuthFallbackReason,
  extra?: LogExtra,
  err?: unknown,
) {
  bump(`${label}:${reason}`);
  // eslint-disable-next-line no-console
  console.warn("[auth-fallback]", { label, reason, ...(extra ?? {}) });
  if (typeof window !== "undefined") {
    void reportClientError({
      source: "auth-fallback",
      message: `${label}: ${reason}`,
      stack: (err as any)?.stack ?? null,
      context: { label, reason, ...(extra ?? {}) },
    });
  }
}

/**
 * Wrap a server function call with auth-fallback behaviour AND structured
 * logging. Returns `fallback` on 401/403 or when the global auth lapse flag
 * is set, and additionally logs when the underlying call resolves to a
 * null/empty payload (useful for tracking silent admin-data misses).
 */
export function withLoggedAuthFallback<T>(
  label: string,
  fn: () => Promise<T>,
  fallback: T,
): () => Promise<T> {
  return async () => {
    if (isAuthLapsed()) {
      logAuthFallback(label, "lapsed");
      return fallback;
    }
    try {
      const value = await fn();
      const isEmpty =
        value == null || (Array.isArray(value) && value.length === 0);
      if (isEmpty) {
        logAuthFallback(label, "empty", {
          isArray: Array.isArray(value),
          isNull: value == null,
        });
      }
      return value;
    } catch (err) {
      if (isAuthError(err)) {
        markAuthLapse();
        logAuthFallback(label, "auth-error", undefined, err);
        return fallback;
      }
      throw err;
    }
  };
}
