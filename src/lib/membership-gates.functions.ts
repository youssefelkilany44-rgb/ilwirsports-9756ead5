/**
 * MEM-5 — Member-aware read-only helpers for surfacing perks.
 *
 * - getHostLimitStatus: current user's active hosted-session count + tier.
 *   Used by Create Session to render an upgrade nudge inline when the free
 *   user is at the host limit (server still re-checks on write).
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FREE_LIMITS, hasPerk, type MembershipTier } from "@/lib/membership-perks";

export const getHostLimitStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    try {
      const { count } = await supabase
        .from("sessions")
        .select("id", { count: "exact", head: true })
        .eq("host_id", userId)
        .neq("status", "cancelled")
        .gte("start_at", new Date().toISOString());

      const { data: tierRaw } = await supabase.rpc("get_active_membership_tier", {
        _user_id: userId,
      });
      const tier: MembershipTier = ((tierRaw as MembershipTier) ?? "free") as MembershipTier;

      const unlimited = hasPerk(tier, "host.unlimited");
      const active = count ?? 0;
      const max = unlimited ? null : FREE_LIMITS.hostActiveMax;
      const atLimit = !unlimited && active >= FREE_LIMITS.hostActiveMax;

      return { active, max, tier, unlimited, atLimit };
    } catch {
      // Fail-OPEN: assume free, no limit-blocking on infra hiccups
      return {
        active: 0,
        max: FREE_LIMITS.hostActiveMax,
        tier: "free" as MembershipTier,
        unlimited: false,
        atLimit: false,
      };
    }
  });
