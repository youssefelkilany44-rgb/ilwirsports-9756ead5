/**
 * Global auth-lapse signal.
 *
 * When any authenticated React Query / mutation observes a 401/403, we mark
 * the app as "in lapse". While in lapse:
 *   - withAuthFallback() short-circuits and returns the typed empty fallback
 *     immediately instead of re-firing the protected server fn (prevents
 *     retry storms while the auth guard navigates to /login).
 *   - useIsAuthLapsed() lets components render <AuthLapseEmpty /> consistently.
 *
 * The lapse clears when:
 *   - the user navigates to /login (or the auth guard redirects them), OR
 *   - a Supabase auth event reports SIGNED_IN / TOKEN_REFRESHED / INITIAL_SESSION
 *     with a real user.
 */
import { useSyncExternalStore } from "react";

let lapsed = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function isAuthLapsed(): boolean {
  return lapsed;
}

export function markAuthLapse(): void {
  if (lapsed) return;
  lapsed = true;
  emit();
  // Best-effort: navigate to /login on the client. Routes' beforeLoad
  // guards will also redirect, but doing it here breaks any in-flight
  // retry loop immediately.
  if (typeof window !== "undefined") {
    const path = window.location.pathname;
    if (path !== "/login" && !path.startsWith("/auth")) {
      // Use replace so the lapsed page doesn't pollute the back stack.
      try {
        window.location.replace("/login");
      } catch {
        // ignore — happy-dom in tests may throw
      }
    }
  }
}

export function clearAuthLapse(): void {
  if (!lapsed) return;
  lapsed = false;
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useIsAuthLapsed(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => lapsed,
    () => false,
  );
}

/** Test-only reset. */
export function __resetAuthLapseForTests(): void {
  lapsed = false;
  listeners.clear();
}
