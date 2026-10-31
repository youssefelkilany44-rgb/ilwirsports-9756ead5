import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "admin_get_store_analytics",
  title: "Admin: store analytics",
  description:
    "Admin only. Returns live gross revenue, paid order count, AOV, top products and abandoned checkouts for 24h/7d/30d/all. Uses real orders and analytics_events; no estimates.",
  inputSchema: {
    time_range: z.enum(["24h", "7d", "30d", "all"]).default("7d"),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);
    const sb = supabaseServiceRole();
    const since =
      input.time_range === "all"
        ? null
        : new Date(Date.now() - (input.time_range === "24h" ? 1 : input.time_range === "7d" ? 7 : 30) * 86400_000).toISOString();
    let orderQuery = sb
      .from("orders")
      .select("id, status, total_cents, payment_mode, created_at")
      .eq("status", "paid");
    if (since) orderQuery = orderQuery.gte("created_at", since);
    const { data: orders, error } = await orderQuery.limit(10000);
    if (error) return errorResult(`Could not read paid orders: ${error.message}`, "analytics_read_failed");
    const paid = (orders ?? []).filter((o: any) => o.payment_mode !== "free");
    const revenue = paid.reduce((n: number, o: any) => n + (o.total_cents ?? 0), 0);
    const ids = paid.map((o: any) => o.id).filter(Boolean);
    const { data: items } = ids.length
      ? await sb.from("order_items").select("product_title, quantity, unit_price_cents").in("order_id", ids).limit(20000)
      : { data: [] as any[] };
    const top = new Map<string, { units: number; revenue_cents: number }>();
    for (const it of items ?? []) {
      const key = String((it as any).product_title ?? "Item");
      const row = top.get(key) ?? { units: 0, revenue_cents: 0 };
      row.units += (it as any).quantity ?? 0;
      row.revenue_cents += ((it as any).quantity ?? 0) * ((it as any).unit_price_cents ?? 0);
      top.set(key, row);
    }
    let abandonedQuery = sb
      .from("orders")
      .select("id", { count: "exact", head: true })
      .in("status", ["abandoned", "failed"]);
    if (since) abandonedQuery = abandonedQuery.gte("created_at", since);
    const { count: abandoned } = await abandonedQuery;
    return jsonResult(
      {
        range: input.time_range,
        revenue_cents: revenue,
        paid_orders: paid.length,
        aov_cents: paid.length ? Math.round(revenue / paid.length) : 0,
        abandoned_orders: abandoned ?? 0,
        top_products: [...top.entries()]
          .map(([title, v]) => ({ title, ...v }))
          .sort((a, b) => b.revenue_cents - a.revenue_cents)
          .slice(0, 5),
      },
      "store_analytics",
    );
  },
});
