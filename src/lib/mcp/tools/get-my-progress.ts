import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { excludeNonXpReasons } from "@/lib/scoring/xp-reasons";

export default defineTool({
  name: "get_my_progress",
  title: "Ask ILWIR: my progress",
  description:
    "Return the signed-in player's XP total, current tier, active streaks, and a suggested next action.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() as string;
    const [xpRes, profileRes, streaksRes, achievementsRes, tierRes] = await Promise.all([
      excludeNonXpReasons(sb.from("xp_events").select("amount")).eq("user_id", userId).limit(2000),
      sb.from("profiles").select("is_verified").eq("id", userId).maybeSingle(),
      sb
        .from("user_streaks")
        .select("current_days, longest_days, freezes_available")
        .eq("user_id", userId)
        .maybeSingle(),
      sb
        .from("user_achievements")
        .select("achievement_id, unlocked_at")
        .eq("user_id", userId)
        .limit(50),
      sb.rpc("get_active_membership_tier", { _user_id: userId }),
    ]);

    if (xpRes.error)
      return errorResult(`Failed to load XP progress: ${xpRes.error.message}`, "query_failed");
    if (profileRes.error)
      return errorResult(`Failed to load profile: ${profileRes.error.message}`, "query_failed");
    if (streaksRes.error)
      return errorResult(`Failed to load streaks: ${streaksRes.error.message}`, "query_failed");
    if (achievementsRes.error)
      return errorResult(
        `Failed to load achievements: ${achievementsRes.error.message}`,
        "query_failed",
      );
    if (tierRes.error)
      return errorResult(`Failed to load membership: ${tierRes.error.message}`, "query_failed");

    const xpTotal = (xpRes.data ?? []).reduce(
      (s: number, r: { amount?: number | null }) => s + (r.amount ?? 0),
      0,
    );
    return jsonResult({
      xp_total: xpTotal,
      tier: (tierRes.data as string | null) ?? null,
      verified: (profileRes.data as any)?.is_verified ?? false,
      streaks: streaksRes.data ?? [],
      achievements: achievementsRes.data ?? [],
      next_action:
        xpTotal === 0
          ? "Join or host your first session to earn XP."
          : "Host a session this week to lift your tier.",
    });
  },
});
