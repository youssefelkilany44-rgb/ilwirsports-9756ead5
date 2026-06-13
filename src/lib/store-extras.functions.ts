// ST-2 Phase B sideloads for the product page.
// READ-ONLY against XP/REWARDS — we never call award_xp or mutate reward_unlocks here.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const sizeSchema = z.object({
  jersey_size: z
    .enum(["XS", "S", "M", "L", "XL", "XXL"])
    .nullable()
    .optional(),
  fit_pref: z.enum(["slim", "regular", "loose"]).nullable().optional(),
});

/** Pre-fill + verified-reviewer + XP/reward sideloads for one product. */
export const getProductExtras = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { product_id: string; reviewer_ids?: string[] }) =>
    z
      .object({
        product_id: z.string().uuid(),
        reviewer_ids: z.array(z.string().uuid()).max(50).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const [profileRes, xpRuleRes, rewardRes, attendedRes] = await Promise.all([
      supabase.from("profiles").select("jersey_size, fit_pref").eq("id", userId).maybeSingle(),
      supabase.from("product_xp_rules").select("*").eq("product_id", data.product_id).maybeSingle(),
      supabase
        .from("reward_unlocks")
        .select("reward_code, percent, label, level, expires_at")
        .eq("user_id", userId)
        .order("level", { ascending: false })
        .limit(1),
      data.reviewer_ids && data.reviewer_ids.length > 0
        ? supabase
            .from("session_participants")
            .select("user_id")
            .in("user_id", data.reviewer_ids)
        : Promise.resolve({ data: [] as Array<{ user_id: string }> }),
    ]);

    const rule: any = xpRuleRes.data ?? null;
    const xp_points: number =
      Number(rule?.xp_amount ?? rule?.points ?? rule?.xp ?? 0) || 0;

    const reward: any = (rewardRes.data ?? [])[0] ?? null;
    const now = new Date();
    const reward_active =
      reward &&
      reward.reward_code &&
      (!reward.expires_at || new Date(reward.expires_at) > now)
        ? {
            code: String(reward.reward_code),
            percent: Number(reward.percent ?? 0),
            label: reward.label ?? null,
            level: Number(reward.level ?? 0),
          }
        : null;

    const verified = new Set<string>(
      (attendedRes.data ?? []).map((r: any) => String(r.user_id)),
    );

    return {
      jersey_size: profileRes.data?.jersey_size ?? null,
      fit_pref: profileRes.data?.fit_pref ?? null,
      xp_points,
      reward: reward_active,
      verified_reviewer_ids: Array.from(verified),
    };
  });

/** Own-row update on profiles.jersey_size / fit_pref. */
export const updateMySizePref = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => sizeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const patch: any = {};
    if (data.jersey_size !== undefined) patch.jersey_size = data.jersey_size;
    if (data.fit_pref !== undefined) patch.fit_pref = data.fit_pref;
    if (Object.keys(patch).length === 0) return { ok: true };
    const { error } = await supabase.from("profiles").update(patch).eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
