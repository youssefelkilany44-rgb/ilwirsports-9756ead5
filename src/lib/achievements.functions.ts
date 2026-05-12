/**
 * Achievements + reward points balance for the current user.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyAchievements = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const [allRes, mineRes, balanceRes, ledgerRes] = await Promise.all([
      supabase
        .from("achievements")
        .select("code, title, description, icon, category, threshold_amount")
        .order("category", { ascending: true }),
      supabase
        .from("user_achievements")
        .select("achievement_code, unlocked_at")
        .eq("user_id", userId),
      supabase
        .from("reward_points_balance")
        .select("balance")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("reward_points_ledger")
        .select("id, delta, source, ref_type, created_at, metadata")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const unlocked = new Map<string, string>(
      (mineRes.data ?? []).map((r: any) => [r.achievement_code, r.unlocked_at]),
    );
    const items = (allRes.data ?? []).map((a: any) => ({
      ...a,
      unlocked: unlocked.has(a.code),
      unlocked_at: unlocked.get(a.code) ?? null,
    }));

    return {
      balance: (balanceRes.data?.balance as number | undefined) ?? 0,
      achievements: items,
      ledger: ledgerRes.data ?? [],
    };
  });
