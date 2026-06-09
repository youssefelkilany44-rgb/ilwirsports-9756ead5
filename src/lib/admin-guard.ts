/**
 * Shared admin route guard.
 *
 * All /admin/* child routes that need an authenticated session use this
 * helper so the redirect target is consistent (always /admin/login —
 * never the user-facing /login) and tracing is uniform.
 *
 * On a successful (session-present) pass we call
 * `notifyNavigationSuccess()` so the redirect-hop counter in the tracer
 * resets and future redirects start from zero.
 */
import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { notifyNavigationSuccess, traceRedirect } from "@/lib/redirect-trace";

export async function requireAdminSession(source: string, pathname?: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    traceRedirect(source, "/admin/login", { pathname, reason: "no-session" });
    // Preserve the original /admin/* path so the login flow can return the
    // user where they came from (e.g. /admin/seo-findings).
    const search = pathname && pathname !== "/admin/login" ? { redirect: pathname } : undefined;
    throw redirect({ to: "/admin/login" as never, search: search as never });
  }
  notifyNavigationSuccess();
}

