import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { getStaffDiagnostics } from "@/lib/admin.functions";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

/**
 * Source of truth: database (user_roles) via server fn `getStaffDiagnostics`.
 * Re-resolves on every auth state change so a sign-in / token refresh /
 * user-update never leaves the UI looking at a stale role.
 *
 * Never reads from localStorage / sessionStorage.
 */
export function useIsAdmin() {
  // 021 T026 — the same admin set the server accepts (admin + super_admin), so a super_admin
  // is never shown a stricter UI than the server enforces.
  return useHasAnyStaffRole(ADMIN_AUTHORITY_ROLES);
}

/** True when the signed-in user holds ANY of the given roles (DB-resolved). */
export function useHasAnyStaffRole(allowed: readonly string[]) {
  const allowedKey = allowed.join(",");
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let cancel = false;

    async function resolve() {
      try {
        const session = await currentSession();
        if (!session) {
          if (!cancel) setIsAdmin(false);
          return;
        }
        const diag = await getStaffDiagnostics();
        const roles: string[] = Array.isArray(diag?.roles) ? diag.roles : [];
        const ok = allowedKey.split(",").some((r) => roles.includes(r));
        if (!cancel) setIsAdmin(ok);
      } catch (e) {
        // Non-staff fallback is correct and safe; warn (not error) so a
        // transient role read never surfaces as a user-facing backend error.
        console.warn("[useIsAdmin] role resolution failed", e);
        if (!cancel) setIsAdmin(false);
      }
    }

    resolve();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "USER_UPDATED" ||
        event === "SIGNED_OUT"
      ) {
        resolve();
      }
    });
    return () => {
      cancel = true;
      sub.subscription.unsubscribe();
    };
  }, [allowedKey]);

  return isAdmin;
}
