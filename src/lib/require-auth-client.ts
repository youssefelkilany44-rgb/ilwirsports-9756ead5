/**
 * `requireAuthClient` — single, race-free client-side auth gate for route
 * `beforeLoad` blocks on top-level (non-`_authenticated/`) routes.
 *
 * It awaits the centralized `authBoot.ready()` promise (which has its own
 * ≤900ms hard timeout) and reads the canonical `authBoot.getState().user`
 * instead of calling `supabase.auth.getSession()` directly. That eliminates
 * the cold-start race where a freshly-mounted route reads `getSession()`
 * before the Supabase client has restored its session from `localStorage`
 * and bounces a signed-in user to `/login` (a P0 visible-flash bug).
 *
 * SSR-safe: returns immediately on the server. The client takes over after
 * hydration; the integration-managed `_authenticated/route.tsx` is still
 * the preferred home for new protected routes — this helper exists to keep
 * existing top-level routes safe without a URL move.
 */
import { redirect } from "@tanstack/react-router";
import { authBoot } from "@/lib/auth-boot";

export async function requireAuthClient(opts?: { to?: string; from?: string }) {
  if (typeof window === "undefined") return;
  await authBoot.ready();
  const user = authBoot.getState().user;
  if (!user) {
    throw redirect({
      to: (opts?.to ?? "/login") as "/login",
      ...(opts?.from ? { search: { redirect: opts.from } } : {}),
    });
  }
}

/** Sync read after `authBoot.ready()` has resolved. Returns null when signed out. */
export function getClientUserId(): string | null {
  return authBoot.getState().user?.id ?? null;
}
