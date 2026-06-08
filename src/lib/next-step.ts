/**
 * Centralized "where should this user land next?" resolver.
 *
 * One source of truth so sign-in, invite acceptance, and onboarding
 * completion all redirect consistently and never loop. Pure function —
 * easy to unit-test, no router or supabase coupling.
 *
 * Priority:
 *   1. Explicit `redirect` param if it's a safe internal path.
 *   2. Pending invite token → resume the invite flow.
 *   3. Not yet onboarded → /onboarding.
 *   4. Default → /.
 */
import { isSafeInternalPath } from "@/lib/redirect-allowlist";

export type NextStepContext = {
  /** ?redirect= param captured from the URL (sign-in deep-link). */
  redirect?: string | null;
  /** Outstanding `/admin/invite/<token>` the user opened pre-login. */
  pendingInviteToken?: string | null;
  /** True once the user has finished onboarding. */
  onboardingComplete?: boolean | null;
  /** True if the user has staff role(s); used to prefer /admin landing. */
  isStaff?: boolean | null;
};

export function resolveNextStep(ctx: NextStepContext): string {
  const redirect = ctx.redirect?.trim();
  if (redirect && isSafeInternalPath(redirect)) return redirect;

  if (ctx.pendingInviteToken) {
    return `/admin/invite/${encodeURIComponent(ctx.pendingInviteToken)}`;
  }

  if (ctx.onboardingComplete === false) return "/onboarding";

  if (ctx.isStaff) return "/admin";

  return "/";
}
