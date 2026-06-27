import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

export type UserStreak = {
  current_days: number;
  longest_days: number;
  freezes_available: number;
  last_active_date: string | null;
};

export const getMyStreak = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserStreak> => {
    const [{ data }, { data: tierData }] = await Promise.all([
      context.supabase
        .from("user_streaks")
        .select("current_days, longest_days, freezes_available, last_active_date")
        .eq("user_id", context.userId)
        .maybeSingle(),
      context.supabase.rpc("get_active_membership_tier", {
        _user_id: context.userId,
      }),
    ]);

    // streak.freezes2 (Plus+) grants 2 freezes/period; free stays at 1.
    const tier = (tierData as MembershipTier | null) ?? "free";
    const cap = hasPerk(tier, "streak.freezes2") ? 2 : 1;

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
