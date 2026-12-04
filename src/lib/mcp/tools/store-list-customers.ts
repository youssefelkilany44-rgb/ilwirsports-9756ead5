import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";

/**
 * R161 — Shopify-parity customer directory for ILWIR Store staff.
 * Aggregates order count, paid spend total, and last order timestamp per customer
 * without exposing raw sensitive credentials or unrelated private fields.
 */
export default defineTool({
  name: "store_list_customers",
  title: "Store: list customers with order count & spend",
  description:
    "Staff only (read-only). Shopify-parity customer directory showing customers with order count, paid spend total (MYR cents), last order date, display name, and city. Supports search filter and limit (max 100).",
  inputSchema: {
    search: z.string().trim().max(100).optional().describe("Filter by display name, username, or city"),
    limit: z.number().int().min(1).max(100).default(25),
    only_with_orders: z.boolean().default(true).describe("When true, returns customers who have placed >= 1 store order"),
    payment_mode: z
      .enum(["live", "all", "sandbox"])
      .default("live")
      .describe("Filter paid spend totals by payment mode (defaults to live so sandbox tests never inflate LTV)"),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);

    const sb = supabaseServiceRole() as any;
    let ordQuery = sb
      .from("orders")
      .select("user_id, status, total_cents, created_at, payment_mode")
      .not("user_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (input.payment_mode !== "all") {
      ordQuery = ordQuery.eq("payment_mode", input.payment_mode);
    }
    const { data: orders, error: ordErr } = await ordQuery;

    if (ordErr) {
      return errorResult(`store_list_customers: failed to load orders (${ordErr.message})`, "db_error");
    }

    const statsByUser = new Map<
      string,
      { order_count: number; paid_order_count: number; paid_total_cents: number; last_order_at: string }
    >();
    for (const o of orders ?? []) {
      const uid = String(o.user_id);
      const cur = statsByUser.get(uid) ?? {
        order_count: 0,
        paid_order_count: 0,
        paid_total_cents: 0,
        last_order_at: String(o.created_at),
      };
      cur.order_count += 1;
      if (o.status === "paid") {
        cur.paid_order_count += 1;
        cur.paid_total_cents += Number(o.total_cents ?? 0);
      }
      if (String(o.created_at) > cur.last_order_at) cur.last_order_at = String(o.created_at);
      statsByUser.set(uid, cur);
    }

    let query = sb
      .from("profiles")
      .select("id, display_name, username, city, display_tier, created_at")
      .order("created_at", { ascending: false })
      .limit(Math.min(200, input.limit * 4));

    if (input.only_with_orders) {
      const ids = Array.from(statsByUser.keys());
      if (ids.length === 0) {
        return jsonResult({ total: 0, customers: [] });
      }
      query = query.in("id", ids.slice(0, 200));
    }

    const { data: profiles, error: profErr } = await query;
    if (profErr) {
      return errorResult(`store_list_customers: failed to load profiles (${profErr.message})`, "db_error");
    }

    const needle = (input.search ?? "").toLowerCase();
    const rows = (profiles ?? [])
      .map((p: any) => {
        const st = statsByUser.get(String(p.id)) ?? {
          order_count: 0,
          paid_order_count: 0,
          paid_total_cents: 0,
          last_order_at: null,
        };
        return {
          user_id: p.id,
          display_name: p.display_name ?? null,
          username: p.username ?? null,
          city: p.city ?? null,
          tier: p.display_tier ?? null,
          order_count: st.order_count,
          paid_order_count: st.paid_order_count,
          paid_total_cents: st.paid_total_cents,
          last_order_at: st.last_order_at,
        };
      })
      .filter((row: any) => {
        if (!needle) return true;
        return (
          String(row.display_name ?? "").toLowerCase().includes(needle) ||
          String(row.username ?? "").toLowerCase().includes(needle) ||
          String(row.city ?? "").toLowerCase().includes(needle)
        );
      })
      .sort((a: any, b: any) => b.paid_total_cents - a.paid_total_cents || b.order_count - a.order_count)
      .slice(0, input.limit);

    return jsonResult({
      total: rows.length,
      only_with_orders: input.only_with_orders,
      customers: rows,
    });
  },
});
