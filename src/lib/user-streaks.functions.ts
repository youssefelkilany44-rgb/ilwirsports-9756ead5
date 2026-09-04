import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { type MembershipTier } from "@/lib/membership-perks";
import {
  calculateStreakMechanic,
  DEFAULT_APP_TIMEZONE,
  type StreakMechanicResult,
} from "@/lib/streak-mechanic";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

export type UserStreak = StreakMechanicResult;

export const getMyStreak = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserStreak> => {
    const [{ data }, tierResult, { data: privateProfile }] = await Promise.all([
      context.supabase
        .from("user_streaks")
        .select("current_days, longest_days, freezes_available, last_active_date")
        .eq("user_id", context.userId)
        .maybeSingle(),
      resolveActiveMembershipTier(context.supabase as any, context.userId),
      context.supabase
        .from("profiles_private")
        .select("reminder_timezone")
        .eq("id", context.userId)
        .maybeSingle(),
    ]);

    if (!tierResult.ok) {
      throw new Error(tierResult.reason);
    }

    const tier = tierResult.tier;
    const timezone = (privateProfile as any)?.reminder_timezone || DEFAULT_APP_TIMEZONE;

    return calculateStreakMechanic({
      current_days: data?.current_days ?? 0,
      longest_days: data?.longest_days ?? 0,
      freezes_available: data?.freezes_available,
      last_active_date: data?.last_active_date ?? null,
      tier,
      timezone,
    });
  });
