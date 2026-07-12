import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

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
    const [{ data: xpRows }, { data: profile }, { data: streaks }, { data: achievements }] =
      await Promise.all([
        sb.from("xp_events").select("xp").eq("user_id", userId).limit(2000),
        sb.from("profiles").select("display_tier, is_verified").eq("id", userId).maybeSingle(),
        sb
          .from("user_streaks")
          .select("kind, current_streak, longest_streak")
          .eq("user_id", userId),
        sb
          .from("user_achievements")
          .select("achievement_id, unlocked_at")
          .eq("user_id", userId)
          .limit(50),
      ]);
    const xpTotal = (xpRows ?? []).reduce((s: number, r: any) => s + (r.xp ?? 0), 0);
    return jsonResult({
      xp_total: xpTotal,
      tier: (profile as any)?.display_tier ?? null,
      verified: (profile as any)?.is_verified ?? false,
      streaks: streaks ?? [],
      achievements: achievements ?? [],
      next_action:
        xpTotal === 0
          ? "Join or host your first session to earn XP."
          : "Host a session this week to lift your tier.",
    });
  },
});
