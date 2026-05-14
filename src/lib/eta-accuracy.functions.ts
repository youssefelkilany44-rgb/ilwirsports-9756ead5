import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type EtaAccuracyPoint = {
  id: string;
  rewardLevel: number;
  predictedEtaDays: number;
  predictedUnlockDate: string;
  actualUnlockDate: string | null;
  accuracyDays: number | null;
  createdAt: string;
};

/**
 * Returns the user's recent ETA prediction snapshots so the rewards page
 * can chart predicted-vs-actual unlock dates and visualise prediction error.
 */
export const getEtaAccuracy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("eta_predictions")
      .select(
        "id, reward_level, predicted_eta_days, predicted_unlock_date, actual_unlock_date, accuracy_days, created_at",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) return { points: [] as EtaAccuracyPoint[] };
    const points: EtaAccuracyPoint[] = (data ?? [])
      .map((r: any) => ({
        id: r.id,
        rewardLevel: r.reward_level,
        predictedEtaDays: r.predicted_eta_days,
        predictedUnlockDate: r.predicted_unlock_date,
        actualUnlockDate: r.actual_unlock_date,
        accuracyDays: r.accuracy_days,
        createdAt: r.created_at,
      }))
      .reverse();
    return { points };
  });
