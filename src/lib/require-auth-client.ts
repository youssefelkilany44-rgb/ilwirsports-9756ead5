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

/**
 * A boot watchdog makes the shell responsive after 900 ms, but it does NOT
 * establish that an unanswered Supabase session is anonymous. Give its
 * INITIAL_SESSION / SIGNED_IN event a bounded opportunity to settle before
 * redirecting a player who followed a WhatsApp session invite.
 */
export const AUTH_CONFIRM_GRACE_MS = 3_500;

async function awaitAuthConfirmation(): Promise<void> {
  await authBoot.ready();
  if (authBoot.getState().authConfirmed) return;

  await new Promise<void>((resolve) => {
    let finished = false;
    let unsubscribe: (() => void) | undefined;
    const finish = () => {
      if (finished) return;
      finished = true;
      unsubscribe?.();
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, AUTH_CONFIRM_GRACE_MS);
    unsubscribe = authBoot.subscribe((state) => {
      if (state.authConfirmed) finish();
    });
    // A late auth event may land between the first check and subscription.
    if (authBoot.getState().authConfirmed) finish();
    if (finished) unsubscribe();
  });
}

export async function requireAuthClient(opts?: { to?: string; from?: string }) {
  if (typeof window === "undefined") return;
  await awaitAuthConfirmation();
  const state = authBoot.getState();
  if (!state.user) {
    throw redirect({
      to: (opts?.to ?? "/login") as "/login",
      search: {
        ...(opts?.from ? { redirect: opts.from } : {}),
        ...(!state.authConfirmed ? { oauth_error: "timeout" } : {}),
      },
    });
  }
}

/** Sync read after `authBoot.ready()` has resolved. Returns null when signed out. */
export function getClientUserId(): string | null {
  return authBoot.getState().user?.id ?? null;
}
