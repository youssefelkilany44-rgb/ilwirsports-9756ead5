import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse } from "@/lib/auth-lapse";
import { resetQueryCacheForSignOut } from "@/lib/query-client-registry";

const AUTH_SNAPSHOT_KEY = "ilwir.auth.snapshot.v1";

/**
 * Sign out from this device, reliably.
 *
 * `supabase.auth.signOut()` talks to the auth server first; when that request
 * fails (offline, expired token, 5xx) the local session could survive, and the
 * old call sites ignored the returned error, navigated to /login — and the
 * next visit to a protected tab let the stale session back in.
 *
 * So: try the normal global sign-out, then verify the session is really gone
 * and force a local-only sign-out plus token cleanup if it is not. Cached
 * queries from the old account are dropped so a second account in the same
 * tab can never be painted with the first account’s data.
 */
export async function signOutClient(): Promise<void> {
  try {
    // Mark the sign-out as deliberate (same flag as signOutEverywhere) so any
    // 401 fired by an in-flight query is not shown as "your session expired".
    window.sessionStorage.setItem("ilwir:signed-out", "1");
  } catch {
    // Storage blocked (private mode): the public-route check still applies.
  }
  try {
    await supabase.auth.signOut();
  } catch {
    /* network error — handled by the local fallback below */
  }
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch {
    /* fall through to the storage sweep */
  }
  try {
    if (typeof window !== "undefined") {
      const storage = window.localStorage;
      const stale: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (
          key &&
          (key === AUTH_SNAPSHOT_KEY ||
            (key.startsWith("sb-") && key.endsWith("-auth-token")))
        ) {
          stale.push(key);
        }
      }
      for (const key of stale) storage.removeItem(key);
    }
  } catch {
    /* storage denied — nothing else to clear */
  }
  clearAuthLapse();
  try {
    resetQueryCacheForSignOut();
  } catch {
    /* cache reset is best-effort */
  }
}
