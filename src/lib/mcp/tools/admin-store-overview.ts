import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { callAdminAggregate, type AdminAggregateClient } from "@/lib/admin-aggregates.server";

// 021 T029 — exact totals from `staff_store_overview_totals` (migration 20261017091000).
type StoreOverviewTotals = {
  products: { total: number; live: number; published: number; draft: number; archived: number };
  orders: { count: number; gross_cents: number };
};

type OverviewProduct = {
  is_active?: boolean | null;
  status?: string | null;
  archived_at?: string | null;
};

export function summariseOverviewProducts(products: OverviewProduct[]) {
  const archived = products.filter(
    (p) => Boolean(p.archived_at) || String(p.status ?? "").toLowerCase() === "archived",
  ).length;
  const published = products.filter(
    (p) => String(p.status ?? "").toLowerCase() === "published" && !p.archived_at,
  ).length;
  const live = products.filter(
    (p) =>
      p.is_active === true &&
      String(p.status ?? "").toLowerCase() === "published" &&
      !p.archived_at,
  ).length;
  const draft = products.filter(
    (p) => String(p.status ?? "").toLowerCase() === "draft" && !p.archived_at,
  ).length;

  return { total: products.length, live, published, draft, archived };
}

export function labelFeedCounts(feed: { items?: unknown[]; skipped?: unknown[] }) {
  return {
    included: feed.items?.length ?? 0,
    included_unit: "feed_items_variants",
    skipped: feed.skipped?.length ?? 0,
    skipped_unit: "products",
  } as const;
}

/** This legacy aggregate intentionally includes all order statuses, including
 * sandbox, unpaid and abandoned. Label its basis in the API contract so no
 * merchant/agent can mistake gross_cents for provider-confirmed sales.
 * Keep gross_cents as a backward-compatible alias; do not fabricate GMV.
 */
export function labelOverviewOrders(orders: { count: number; gross_cents: number }) {
  if (
    !Number.isSafeInteger(orders.count) ||
    orders.count < 0 ||
    !Number.isSafeInteger(orders.gross_cents)
  ) {
    throw new Error("Invalid overview order aggregate");
  }
  return {
    total: orders.count,
    gross_cents: orders.gross_cents,
    order_value_all_statuses_cents: orders.gross_cents,
    financial_basis: "all_order_statuses_including_sandbox_pending_abandoned_not_captured_revenue",
    captured_revenue_verified: false,
    currency_basis: "legacy_unsegregated_minor_units_not_a_currency_total",
  } as const;
}

/** A partial KPI response is more dangerous than an explicit tool failure. */
export function overviewReadFailed(
  reads: Array<{ error?: unknown | null }>,
  feedFailed: boolean,
): boolean {
  return feedFailed || reads.some((read) => Boolean(read.error));
}

export default defineTool({
  name: "admin_store_overview",
  title: "Admin: store overview",
  description:
    "Staff/Admin. Catalog/feed counts, ALL-STATUS order-value totals (gross_cents includes sandbox, abandoned and unpaid orders; NOT captured revenue or a currency-normalized total), active offers and boosts. Use admin_get_store_analytics for verified live revenue.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      const nowIso = new Date().toISOString();
      const { loadFeedItems } = await import("@/lib/store-feed.server");
      // 021 T029 / FR-015: product breakdown and order count/gross come from one exact aggregate.
      // Summing returned rows would stop at PostgREST's default row cap, so no row sample is used.
      const [totalsRes, boosts, offers, feed] = await Promise.all([
        callAdminAggregate<StoreOverviewTotals>(
          sb as unknown as AdminAggregateClient,
          "staff_store_overview_totals",
          { p_actor: g.userId },
        ).then(
          (value) => ({ value, error: null as unknown }),
          (error: unknown) => ({ value: null as StoreOverviewTotals | null, error }),
        ),
        sb.from("xp_boosts").select("id", { count: "exact" }).gt("expires_at", nowIso),
        sb.from("store_gwp_offers").select("id", { count: "exact" }).eq("active", true),
        loadFeedItems(),
      ]);
      if (overviewReadFailed([totalsRes, boosts, offers], feed.error) || totalsRes.value === null) {
        return errorResult("Could not compute overview", "overview_failed");
      }
      const totals = totalsRes.value;
      return jsonResult(
        {
          products: totals.products,
          feed: labelFeedCounts(feed),
          orders: labelOverviewOrders(totals.orders),
          offers_active: offers.count ?? 0,
          boosts_active: boosts.count ?? 0,
        },
        "overview",
      );
    } catch {
      return errorResult("Could not compute overview", "overview_failed");
    }
  },
});
