import { REWARDS_CATALOG, type RewardDef } from "@/lib/rewards-catalog";

type RewardUnlockRow = Omit<RewardDef, "code"> & { user_id: string; reward_code: string };
type InsertedReward = Omit<RewardDef, "code"> & { reward_code: string };

type RewardUnlockStore = {
  from: (table: "reward_unlocks") => {
    upsert: (
      rows: RewardUnlockRow[],
      options: { onConflict: string; ignoreDuplicates: boolean },
    ) => {
      // PromiseLike, not Promise: Supabase's PostgrestFilterBuilder is a thenable
      // that lacks catch/finally, so requiring the full Promise shape rejects the
      // real client. This function only awaits the result, so `then` is enough.

      select: (columns?: string) => PromiseLike<{
        data: InsertedReward[] | null;
        error: { message: string } | null;
      }>;
    };
  };
};

export type RewardUnlockNotification = {
  title: string;
  body: string;
  link: string;
};

/**
 * Grants every catalog tier reached by the current level on a Rewards visit.
 * The database conflict key makes retries and five-tier recalibrations idempotent;
 * only rows inserted by this call produce a single summary notification.
 */
export async function grantEligibleRewards(
  store: RewardUnlockStore,
  userId: string,
  level: number,
  notify: (notification: RewardUnlockNotification) => Promise<void>,
): Promise<RewardDef[]> {
  const eligible = REWARDS_CATALOG.filter((reward) => level >= reward.level);
  if (eligible.length === 0) return [];

  const { data, error } = await store
    .from("reward_unlocks")
    .upsert(
      eligible.map((reward) => ({
        user_id: userId,
        reward_code: reward.code,
        level: reward.level,
        percent: reward.percent,
        label: reward.label,
      })),
      { onConflict: "user_id,reward_code", ignoreDuplicates: true },
    )
    .select("reward_code,level,percent,label");
  if (error) throw new Error(`Unable to grant rewards: ${error.message}`);

  const inserted = data ?? [];
  if (inserted.length === 0) return [];

  const codes = inserted.map((reward) => reward.reward_code).join(", ");
  await notify({
    title: inserted.length === 1 ? "Reward unlocked" : "Rewards unlocked",
    body:
      inserted.length === 1
        ? `${inserted[0].percent}% off · ${inserted[0].label} (${inserted[0].reward_code}) is ready to use.`
        : `${inserted.length} rewards unlocked: ${codes}. Your new codes are ready to use.`,
    link: "/rewards",
  });

  return inserted.map((reward) => ({
    code: reward.reward_code,
    level: reward.level,
    percent: reward.percent,
    label: reward.label,
  }));
}
