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
import { COMPETITION_ROLES } from "@/lib/competition-roles";

/**
 * Returns the signed-in user's id so the caller can key a cache on it.
 * Throws the same /admin/login redirect as before when there is no session.
 */
export async function requireAdminSession(
  source: string,
  pathname?: string,
): Promise<{ userId: string }> {
  // Spec 017 FR-017-12 (D-018): never wait forever for the session restore.
  const { withTimeout } = await import("@/lib/timeout");
  const { data } = await withTimeout(supabase.auth.getSession(), 6_000, "admin session restore");
  if (!data.session) {
    traceRedirect(source, "/admin/login", { pathname, reason: "no-session" });
    // Preserve the original /admin/* path so the login flow can return the
    // user where they came from (e.g. /admin/seo-findings).
    const search = pathname && pathname !== "/admin/login" ? { redirect: pathname } : undefined;
    throw redirect({ to: "/admin/login" as never, search: search as never });
  }
  notifyNavigationSuccess();
  return { userId: data.session.user.id };
}

/** The leagues admin sub-tabs are available to ILWIR competition roles, including tournament managers. */
export async function requireCompetitionStaffSession(source: string, pathname?: string) {
  await requireAdminSession(source, pathname);
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) throw new Error("Forbidden: competition staff required.");
  for (const role of COMPETITION_ROLES) {
    const { data, error } = await supabase.rpc("has_role", {
      _user_id: session.user.id,
      _role: role,
    });
    if (error) throw new Error("Could not verify competition staff access.");
    if (data === true) return;
  }
  throw new Error("Forbidden: competition staff required.");
}
