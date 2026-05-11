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
  // Soft signal only — never hard-reload the SPA. A 401/403 might just be
  // a transient token-refresh race; queries short-circuit via the lapse
  // flag, and the route's `beforeLoad` guard handles redirecting to /login
  // on the next navigation. We dispatch a custom event so a top-level
  // listener can perform a soft router navigation if a true sign-out is
  // confirmed by Supabase. Hard `window.location.replace` was destroying
  // navigation state, modals, scroll position, and forms on every transient
  // 401 — root cause of "kicked back to home" reports.
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("ilwir:auth-lapse"));
    } catch {
      // ignore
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
