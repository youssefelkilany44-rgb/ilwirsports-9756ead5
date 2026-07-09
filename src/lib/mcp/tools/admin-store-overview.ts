import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";

export default defineTool({
  name: "admin_store_overview",
  title: "Admin: store overview",
  description: "Admin-only. High-level store KPIs: product counts, feed included/skipped, orders, active offers, active boosts.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    try {
      const sb = supabaseServiceRole();
      const nowIso = new Date().toISOString();
      const { loadFeedItems } = await import("@/lib/store-feed.server");
      const [prod, ord, boosts, offers, feed] = await Promise.all([
        sb.from("products").select("id, is_active, is_public", { count: "exact" }),
        sb.from("orders").select("id, status, total_cents", { count: "exact" }).limit(1000),
        sb.from("xp_boosts").select("id", { count: "exact" }).gt("expires_at", nowIso),
        sb.from("store_gwp_offers").select("id", { count: "exact" }).eq("is_active", true),
        loadFeedItems(),
      ]);
      const products = prod.data ?? [];
      const orders = ord.data ?? [];
      return jsonResult({
        products: {
          total: prod.count ?? products.length,
          live: products.filter((p: any) => p.is_active && p.is_public).length,
          draft: products.filter((p: any) => !p.is_active || !p.is_public).length,
        },
        feed: { included: feed.items.length, skipped: (feed.skipped ?? []).length },
        orders: {
          total: ord.count ?? orders.length,
          gross_cents: orders.reduce((s: number, r: any) => s + (r.total_cents ?? 0), 0),
        },
        offers_active: offers.count ?? 0,
        boosts_active: boosts.count ?? 0,
      }, "overview");
    } catch (e: any) {
      return errorResult("Could not compute overview", "overview_failed");
    }
  },
});
