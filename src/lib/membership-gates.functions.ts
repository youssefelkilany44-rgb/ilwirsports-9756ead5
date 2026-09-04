/**
 * MEM-5 — Member-aware read-only helpers for surfacing perks.
 *
 * - getHostLimitStatus: current user's active hosted-session count + tier.
 *   Used by Create Session to render an upgrade nudge inline when the free
 *   user is at the host limit (server still re-checks on write).
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FREE_LIMITS, hasPerk } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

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

      const tierResult = await resolveActiveMembershipTier(supabase, userId);
      if (!tierResult.ok) {
        return {
          active: count ?? 0,
          max: null,
          tier: null,
          unlimited: false,
          atLimit: false,
          membershipUnavailable: true,
        };
      }
      const tier = tierResult.tier;

      const unlimited = hasPerk(tier, "host.unlimited");
      const active = count ?? 0;
      const max = unlimited ? null : FREE_LIMITS.hostActiveMax;
      const atLimit = !unlimited && active >= FREE_LIMITS.hostActiveMax;

      return { active, max, tier, unlimited, atLimit };
    } catch {
      // Do not invent a Free tier on an infrastructure failure. The client
      // treats this neutral response as unavailable and renders no upgrade
      // claim; createSession still performs its own server-side check.
      return {
        active: 0,
        max: null,
        tier: null,
        unlimited: false,
        atLimit: false,
        membershipUnavailable: true,
      };
    }
  });
