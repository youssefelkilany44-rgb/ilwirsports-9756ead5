import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type UserStreak = {
  current_days: number;
  longest_days: number;
  freezes_available: number;
  last_active_date: string | null;
};

export const getMyStreak = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<UserStreak> => {
    const { data } = await context.supabase
      .from("user_streaks")
      .select("current_days, longest_days, freezes_available, last_active_date")
      .eq("user_id", context.userId)
      .maybeSingle();
    return (
      data ?? {
        current_days: 0,
        longest_days: 0,
        freezes_available: 1,
        last_active_date: null,
      }
    );
  });
