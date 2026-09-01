import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

// Re-export the canonical admin-user server functions so callers can import
// everything from a single module without duplicating their logic.
export {
  listAdminUsers,
  getAdminUserDetail,
  setUserSuspension,
  revokeAdminRole,
  grantAdminByEmail,
} from "@/lib/admin.functions";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

/**
 * Extra detail-drawer data not covered by getAdminUserDetail:
 * clubs, orders count, reports against, notification opt-in, last seen, xp.
 */
export const getAdminUserExtras = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { userId: string }) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const target = data.userId;

    const [clubsRes, ordersRes, reportsRes, privRes, presenceRes, xpRes, emailRes] =
      await Promise.all([
        supabaseAdmin
          .from("club_members")
          .select("club_id, role", { count: "exact" })
          .eq("user_id", target),
        supabaseAdmin
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("user_id", target),
        supabaseAdmin
          .from("reports")
          .select("id", { count: "exact", head: true })
          .eq("target_type", "user" as any)
          .eq("target_id", target),
        supabaseAdmin
          .from("profiles_private")
          .select(
            "notif_sessions, notif_clubs, reminders_enabled, prayer_reminders_enabled, preferred_city",
          )
          .eq("id", target)
          .maybeSingle(),
        supabaseAdmin
          .from("user_presence")
          .select("last_seen_at, status")
          .eq("user_id", target)
          .maybeSingle(),
        excludeNonXpReasons(supabaseAdmin.from("xp_events").select("amount").eq("user_id", target)),
        supabaseAdmin.auth.admin.getUserById(target),
      ]);

    const xpTotal = (xpRes.data ?? []).reduce(
      (a: number, r: any) => a + (Number(r.amount) || 0),
      0,
    );

    return {
      clubsCount: clubsRes.count ?? clubsRes.data?.length ?? 0,
      clubs: clubsRes.data ?? [],
      ordersCount: ordersRes.count ?? 0,
      reportsAgainst: reportsRes.count ?? 0,
      notifOptIn: privRes.data ?? null,
      lastSeen: presenceRes.data ?? null,
      xpTotal,
      email: (emailRes as any)?.data?.user?.email ?? null,
    };
  });
