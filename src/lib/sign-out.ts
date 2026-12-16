import { supabase } from "@/integrations/supabase/client";
import type { QueryClient } from "@tanstack/react-query";

/**
 * One sign-out path, so every entry point clears the same state.
 *
 * A cached region or a warm query result surviving a sign-out shows the next
 * person the previous user's world for a moment, which is worse than a slow
 * paint. Clearing here means the settings screens cannot drift from the profile
 * screen's simpler version.
 */
export async function signOutEverywhere(queryClient?: QueryClient): Promise<void> {
  try {
    // Mark the sign-out as deliberate so the auth-lapse sheet says "signed out"
    // rather than "your session expired" when it appears on the next screen.
    window.sessionStorage.setItem("ilwir:signed-out", "1");
  } catch {
    // Storage blocked (private mode): the sheet falls back to the lapse wording.
  }
  try {
    await supabase.auth.signOut();
  } catch {
    // An expired or missing session is already signed out.
  }
  try {
    queryClient?.clear();
  } catch {
    // A cache that will not clear must not block the sign-out.
  }
  try {
    // Region and place preferences are per-person. Today the app stores none of
    // these, so this matches nothing - it is here so that the day one is added,
    // it does not survive a sign-out.
    for (const key of Object.keys(localStorage)) {
      if (/region|geo|city|location/i.test(key) && !key.startsWith("sb-")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Storage blocked (private mode): nothing to clear.
  }
}
