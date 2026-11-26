import { describe, expect, it } from "vitest";
import { feedFilterReadFailed } from "@/lib/mcp/tools/admin-list-products";
import {
  labelFeedCounts,
  labelOverviewOrders,
  overviewReadFailed,
  summariseOverviewProducts,
} from "@/lib/mcp/tools/admin-store-overview";

describe("admin store overview contract", () => {
  it("keeps live, published, draft, and archived product states distinct", () => {
    const counts = summariseOverviewProducts([
      { is_active: true, status: "published", archived_at: null },
      { is_active: false, status: "published", archived_at: null },
      { is_active: false, status: "draft", archived_at: null },
      { is_active: false, status: "published", archived_at: "2026-09-01T00:00:00Z" },
      { is_active: false, status: "archived", archived_at: null },
    ]);

    expect(counts).toEqual({ total: 5, live: 1, published: 2, draft: 1, archived: 2 });
  });

  it("does not relabel archived rows as drafts", () => {
    const counts = summariseOverviewProducts([
      { is_active: false, status: "archived", archived_at: "2026-09-01T00:00:00Z" },
    ]);

    expect(counts.archived).toBe(1);
    expect(counts.draft).toBe(0);
  });

  it("labels included feed rows as feed items or variants, not products", () => {
    expect(
      labelFeedCounts({ items: [{ id: "p:v1" }, { id: "p:v2" }], skipped: [{ id: "p2" }] }),
    ).toEqual({
      included: 2,
      included_unit: "feed_items_variants",
      skipped: 1,
      skipped_unit: "products",
    });
  });

  it("makes all-status gross order value explicitly NOT captured live revenue", () => {
    const summary = labelOverviewOrders({ count: 131, gross_cents: 823200 });
    expect(summary).toEqual({
      total: 131,
      gross_cents: 823200,
      order_value_all_statuses_cents: 823200,
      financial_basis:
        "all_order_statuses_including_sandbox_pending_abandoned_not_captured_revenue",
      captured_revenue_verified: false,
      currency_basis: "legacy_unsegregated_minor_units_not_a_currency_total",
    });
    expect(summary.financial_basis).toContain("sandbox");
    expect(summary.financial_basis).toContain("abandoned");
  });

  it("refuses malformed or precision-lost all-status aggregates", () => {
    for (const orders of [
      { count: -1, gross_cents: 5 },
      { count: 2.5, gross_cents: 5 },
      { count: 1, gross_cents: Number.NaN },
      { count: 1, gross_cents: Number.MAX_SAFE_INTEGER + 1 },
    ])
      expect(() => labelOverviewOrders(orders)).toThrow("Invalid overview order aggregate");
  });
  it("fails closed when any KPI read or the feed read fails", () => {
    expect(overviewReadFailed([{ error: null }, { error: null }], false)).toBe(false);
    expect(overviewReadFailed([{ error: new Error("orders unavailable") }], false)).toBe(true);
    expect(overviewReadFailed([{ error: null }], true)).toBe(true);
  });

  it("fails closed when the filtered product feed cannot be read", () => {
    expect(feedFilterReadFailed({ error: null })).toBe(false);
    expect(feedFilterReadFailed({ error: new Error("catalogue unavailable") })).toBe(true);
  });
});
