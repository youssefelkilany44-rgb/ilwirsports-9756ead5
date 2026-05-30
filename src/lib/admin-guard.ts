/**
 * Shared admin route guard.
 *
 * All /admin/* child routes that need an authenticated session use this
 * helper so the redirect target is consistent (always /admin/login —
 * never the user-facing /login) and tracing is uniform.
 *
 * The parent /admin route additionally verifies staff role. Child routes
 * only need to assert a session exists; the parent's beforeLoad runs
 * first during nested matching and handles role enforcement.
 */
import { redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { traceRedirect } from "@/lib/redirect-trace";

export async function requireAdminSession(source: string, pathname?: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    traceRedirect(source, "/admin/login", { pathname, reason: "no-session" });
    throw redirect({ to: "/admin/login" as never });
  }
}
