import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Returns whether the current user has staff (admin or moderator) privileges
 * AND a daily count of audit-log writes by that user (for the lens banner).
 *
 * Safe to call from any authenticated client. Returns { isStaff: false }
 * for non-staff — never throws on permission.
 */
export const getMyStaffStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;

    const [adminRes, modRes] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
    ]);

    const isAdmin = !adminRes.error && adminRes.data === true;
    const isModerator = !modRes.error && modRes.data === true;
    const isStaff = isAdmin || isModerator;

    if (!isStaff) {
      return { isStaff: false, isAdmin: false, isModerator: false, actionsToday: 0 };
    }

    // Count audit log writes by this user today (best-effort; ignore errors).
    let actionsToday = 0;
    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from("admin_audit_log")
        .select("id", { count: "exact", head: true })
        .eq("actor_user_id", userId)
        .gte("created_at", startOfDay.toISOString());
      actionsToday = count ?? 0;
    } catch {
      actionsToday = 0;
    }

    return { isStaff: true, isAdmin, isModerator, actionsToday };
  });
