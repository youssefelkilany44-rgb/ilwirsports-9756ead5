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
    throw redirect({ to: "/login" as "/login" });
  }
  try {
    const diag = await getStaffDiagnostics();
    const isStaff =
      !!diag &&
      (diag.isAdmin ||
        (diag as any).isModerator ||
        (diag as any).isSupport ||
        (diag as any).isStaff);
    if (!isStaff) {
      throw redirect({ to: "/" as "/" });
    }
  } catch (e) {
    if ((e as any)?.isRedirect) throw e;
    throw redirect({ to: "/" as "/" });
  }
}
