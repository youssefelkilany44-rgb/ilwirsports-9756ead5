/**
 * Client-side staff gate for top-level dev/QA routes (poster QA, etc.).
 *
 * SSR-safe: returns immediately on the server. After hydration it awaits
 * authBoot, then asks `getStaffDiagnostics` whether the current user has
 * any staff role. Non-staff users are bounced to `/`.
 */
import { redirect } from "@tanstack/react-router";
import { authBoot } from "@/lib/auth-boot";
import { getStaffDiagnostics } from "@/lib/admin.functions";

export async function requireStaffClient() {
  if (typeof window === "undefined") return;
  await authBoot.ready();
  const user = authBoot.getState().user;
  if (!user) {
    throw redirect({ to: "/login" as const });
  }
  try {
    const diag = await getStaffDiagnostics();
    if (!diag?.isStaff && !diag?.isAdmin) {
      throw redirect({ to: "/" as const });
    }
  } catch (e) {
    if ((e as any)?.isRedirect) throw e;
    throw redirect({ to: "/" as const });
  }
}
