import type { Session, SupabaseClient } from "@supabase/supabase-js";

type OAuthAuthClient = Pick<SupabaseClient["auth"], "getSession" | "onAuthStateChange">;

/**
 * OAuth redirects can take longer than the normal app-shell auth boot budget.
 * Wait for the initial session read or the first signed-in auth event without
 * leaving the callback page hanging indefinitely.
 */
export function waitForOAuthSession(
  auth: OAuthAuthClient,
  timeoutMs = 8_000,
): Promise<Session | null> {
  return new Promise((resolve) => {
    let settled = false;
    const cleanup: { unsubscribe?: () => void } = {};

    const finish = (session: Session | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup.unsubscribe?.();
      resolve(session);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const result = auth.onAuthStateChange((_event, session) => {
      if (session) finish(session);
    });
    cleanup.unsubscribe = () => result.data.subscription.unsubscribe();
    if (settled) cleanup.unsubscribe();

    void auth
      .getSession()
      .then(({ data, error }) => {
        if (error) return finish(null);
        if (data.session) finish(data.session);
      })
      .catch(() => finish(null));
  });
}
