/**
 * Shared FCM test helpers — keeps backoff/cooldown timing deterministic so
 * the integration suite stays stable across CI runners.
 *
 * All FCM auto-retries are scheduled via setTimeout with exponential backoff
 * (1s → 2s → 4s, capped at 30s) and toasts have a 4s cooldown. Real timers
 * are inherently flaky under load. These helpers force fake timers and
 * provide a single "drain everything" function that advances past every
 * scheduled retry plus the cooldown window in one shot.
 */
import { vi } from "vitest";

export const FCM_BACKOFF_BASE_MS = 1_000;
export const FCM_TOAST_COOLDOWN_MS = 4_000;
export const FCM_RETRY_MAX = 3;

/** Microtask flush — drain promise continuations between timer ticks. */
export async function flush(times = 12): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

/** Install fake timers with a CI-safe baseline configuration. */
export function useFcmFakeTimers(): void {
  vi.useFakeTimers({ shouldAdvanceTime: false });
}

/**
 * Advance through every backoff step up to FCM_RETRY_MAX, draining
 * microtasks between each tick. Use after the first failing getDeviceToken()
 * call to deterministically reach the final "Settings" toast.
 */
export async function drainAllFcmRetries(): Promise<void> {
  for (let attempt = 1; attempt < FCM_RETRY_MAX; attempt++) {
    const delay = FCM_BACKOFF_BASE_MS * 2 ** (attempt - 1);
    await vi.advanceTimersByTimeAsync(delay);
    await flush();
  }
  // Past the toast cooldown so the final "Open settings" toast fires.
  await vi.advanceTimersByTimeAsync(FCM_TOAST_COOLDOWN_MS + 500);
  await flush();
}

/** Reset module graph and FCM internal state — call inside each test. */
export async function freshFcm() {
  vi.resetModules();
  const mod = await import("@/lib/fcm");
  mod.__resetFcmRetryStateForTests();
  return mod;
}
