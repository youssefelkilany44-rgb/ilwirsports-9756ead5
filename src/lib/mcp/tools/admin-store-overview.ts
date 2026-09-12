import { defineTool } from "@lovable.dev/mcp-js";
import { requireAdmin, guardError, supabaseServiceRole, jsonResult, errorResult } from "./_admin";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";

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
    "Staff/Admin. High-level store KPIs: product counts, feed included/skipped, orders, active offers, active boosts.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    const g = await requireStaff(ctx, STORE_ROLES);
    if (!g.ok) return guardStaffError(g);

    try {
      const sb = supabaseServiceRole();
      const nowIso = new Date().toISOString();
      const { loadFeedItems } = await import("@/lib/store-feed.server");
      const [prod, ord, boosts, offers, feed] = await Promise.all([
        sb.from("products").select("id, is_active, status, archived_at", { count: "exact" }),
        sb.from("orders").select("id, status, total_cents", { count: "exact" }).limit(1000),
        sb.from("xp_boosts").select("id", { count: "exact" }).gt("expires_at", nowIso),
        sb.from("store_gwp_offers").select("id", { count: "exact" }).eq("active", true),
        loadFeedItems(),
      ]);
      if (overviewReadFailed([prod, ord, boosts, offers], feed.error)) {
        return errorResult("Could not compute overview", "overview_failed");
      }
      const products = (prod.data ?? []) as any[];
      const orders = (ord.data ?? []) as any[];
      if (typeof ord.count === "number" && ord.count > orders.length) {
        return errorResult(
          "Could not compute overview from a truncated order result",
          "overview_failed",
        );
      }
      return jsonResult(
        {
          products: {
            ...summariseOverviewProducts(products),
            total: prod.count ?? products.length,
          },
          feed: labelFeedCounts(feed),
          orders: {
            total: ord.count ?? orders.length,
            gross_cents: orders.reduce((s: number, r: any) => s + (r.total_cents ?? 0), 0),
          },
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
