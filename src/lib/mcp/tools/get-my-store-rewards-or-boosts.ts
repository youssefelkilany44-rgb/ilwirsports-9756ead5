import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_store_rewards_or_boosts",
  title: "Get my rewards and active boosts",
  description: "Return the signed-in user's active XP boosts and reward points balance.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Not authenticated", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const nowIso = new Date().toISOString();
    const [{ data: boosts, error: boostsError }, { data: ledger, error: ledgerError }] =
      await Promise.all([
        sb
          .from("xp_boosts")
          .select("id, multiplier, source, expires_at, order_id, created_at")
          .gt("expires_at", nowIso),
        sb.from("reward_points_ledger").select("delta").limit(1000),
      ]);
    if (boostsError || ledgerError) {
      return errorResult("Could not load your store rewards.", "store_read_failed");
    }
    const balance = (ledger ?? []).reduce((s: number, r: any) => s + (r.delta ?? 0), 0);
    return jsonResult({ active_boosts: boosts ?? [], reward_points_balance: balance });
  },
});
