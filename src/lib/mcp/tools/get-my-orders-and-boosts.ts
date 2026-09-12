import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_orders_and_boosts",
  title: "Ask ILWIR: my orders and boosts",
  description:
    "Return recent store orders, active XP boosts, and reward-points balance for the signed-in player.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const nowIso = new Date().toISOString();
    const [
      { data: orders, error: ordersError },
      { data: boosts, error: boostsError },
      { data: ledger, error: ledgerError },
    ] = await Promise.all([
      sb
        .from("orders")
        .select("id, status, total_cents, currency, created_at, tracking_number")
        .order("created_at", { ascending: false })
        .limit(10),
      sb
        .from("xp_boosts")
        .select("id, multiplier, source, expires_at, order_id")
        .gt("expires_at", nowIso),
      sb.from("reward_points_ledger").select("delta").limit(1000),
    ]);
    if (ordersError || boostsError || ledgerError) {
      return errorResult("Could not load your store activity.", "store_read_failed");
    }
    const balance = (ledger ?? []).reduce((s: number, r: any) => s + (r.delta ?? 0), 0);
    return jsonResult({
      orders: orders ?? [],
      active_boosts: boosts ?? [],
      reward_points_balance: balance,
    });
  },
});
