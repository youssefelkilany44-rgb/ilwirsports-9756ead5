import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "list_my_orders",
  title: "List my store orders",
  description: "Return the signed-in user's store orders (RLS scoped).",
  inputSchema: { limit: z.number().int().min(1).max(50).optional() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Not authenticated", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("orders")
      .select("id, status, total_cents, currency, created_at, fulfillment_status, payment_status")
      .order("created_at", { ascending: false })
      .limit(limit ?? 20);
    if (error) return errorResult("Could not load orders", "orders_read_failed");
    return jsonResult({ orders: data ?? [] });
  },
});
