import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk } from "@/lib/membership-perks";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";

export type UserStreak = {
  current_days: number;
  longest_days: number;
  freezes_available: number;
  last_active_date: string | null;
};

export const getMyStreak = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserStreak> => {
    const [{ data }, tierResult] = await Promise.all([
      context.supabase
        .from("user_streaks")
        .select("current_days, longest_days, freezes_available, last_active_date")
        .eq("user_id", context.userId)
        .maybeSingle(),
      resolveActiveMembershipTier(context.supabase as any, context.userId),
    ]);

    // streak.freezes2 (Plus+) grants 2 freezes/period; free stays at 1.
    const cap = tierResult.ok && hasPerk(tierResult.tier, "streak.freezes2") ? 2 : 1;

    if (!data) {
      return {
        current_days: 0,
        longest_days: 0,
        freezes_available: cap,
        last_active_date: null,
      };
    }
    return { ...data, freezes_available: Math.min(data.freezes_available ?? 0, cap) };
  });
