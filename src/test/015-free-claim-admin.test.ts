/**
 * Spec 015 T032 (FR-D02) — admin visibility + honest revenue for free claims.
 *
 * Proves:
 *   − a `payment_mode='free'` order renders the "Free" chip in the orders list;
 *   − revenue metrics EXCLUDE free orders while orders/units still count them;
 *   − the analytics `live.revenue_cents` read excludes free but `live.orders`
 *     still includes them.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => opts,
  Outlet: () => null,
  useRouterState: () => "/admin/orders",
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: () => ({}), validator: () => ({ server: () => ({}) }) }),
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      validator: () => chain,
      handler: () => vi.fn(),
    };
    return chain;
  },
}));
vi.mock("@/lib/admin.functions", () => ({ listOrders: vi.fn(), updateOrderStatus: vi.fn() }));
vi.mock("@/components/admin/TabGuide", () => ({ TabGuide: () => null }));
vi.mock("@/components/admin/PaymentModeBadge", () => ({ PaymentModeBadge: () => null }));
vi.mock("@/components/admin/StoreAdminSurfaceState", () => ({
  StoreAdminSurfaceState: ({ children }: any) => React.createElement("div", null, children),
}));
vi.mock("@/components/identity/AvatarTier", () => ({
  AvatarTier: () => null,
  asDisplayTier: () => null,
}));
vi.mock("@/lib/order-fulfilment-sla", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    fulfilmentUrgency: () => ({ state: "ok", badge: null, label: "" }),
    sortByUrgency: (rows: unknown[]) => rows,
    lateCount: () => 0,
  };
});
vi.mock("@/lib/order-status-flow", () => ({
  nextOrderAction: () => null,
  canCancelOrder: () => false,
  orderWaitingReason: () => null,
}));
vi.mock("@/lib/order-search", () => ({ filterOrders: (rows: unknown[]) => rows }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/store-feed.server", () => ({ loadFeedItems: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { OrderFreeChip } from "@/routes/admin.orders";
import { orderIsFree } from "@/lib/store/order-free";
import { summariseStoreToday } from "@/lib/store-today";
import { summarizeProductLineValues } from "@/lib/store-brain-segmented";

afterEach(() => cleanup());

const NOW = new Date("2026-09-07T06:00:00Z");
const order = (over: Record<string, unknown> = {}) => ({
  id: "o1",
  status: "paid",
  total_cents: 7900,
  currency: "MYR",
  created_at: "2026-09-07T02:00:00Z",
  paid_at: "2026-09-07T02:00:00Z",
  ...over,
});

describe("015 T032 — the Free chip", () => {
  it("renders for a free order and not for a paid one", () => {
    const { unmount } = render(
      React.createElement(OrderFreeChip, { order: { payment_mode: "free" } }),
    );
    const chip = screen.getByTestId("order-free-chip");
    expect(chip.textContent).toBe("Free");
    unmount();

    render(React.createElement(OrderFreeChip, { order: { payment_mode: "live" } }));
    expect(screen.queryByTestId("order-free-chip")).toBeNull();
  });

  it("orderIsFree matches only payment_mode='free'", () => {
    expect(orderIsFree({ payment_mode: "free" })).toBe(true);
    expect(orderIsFree({ payment_mode: "FREE" })).toBe(true);
    expect(orderIsFree({ payment_mode: "live" })).toBe(false);
    expect(orderIsFree({ payment_mode: "sandbox" })).toBe(false);
    expect(orderIsFree({ payment_mode: null })).toBe(false);
    expect(orderIsFree(null)).toBe(false);
  });
});

describe("015 T032 — revenue excludes free, orders/units count it", () => {
  it("store-today: a free order is counted as an order but never as cash", () => {
    const summary = summariseStoreToday(
      [
        order({ id: "paid", total_cents: 7900, payment_mode: "live" }),
        // Defensive: even a mis-stamped free order with cents must not read as cash.
        order({ id: "free", total_cents: 5000, payment_mode: "free" }),
      ],
      NOW,
    );
    expect(summary.paidTodayCents).toBe(7900);
    expect(summary.paidWeekCents).toBe(7900);
    expect(summary.ordersPaidToday).toBe(2);
  });

  it("store-brain: a free claim's units count, its cents do not", () => {
    const agg = summarizeProductLineValues([
      {
        payment_mode: "live",
        currency: "MYR",
        order_items: [{ product_id: "p1", product_title: "Jersey", quantity: 2, unit_price_cents: 8900 }],
      },
      {
        payment_mode: "free",
        order_items: [{ product_id: "p1", product_title: "Jersey", quantity: 3, unit_price_cents: 0 }],
      },
    ]);
    expect(agg.rows).toEqual([
      expect.objectContaining({id:"p1",kind:"free",currency:null,units:3,revenueCents:0}),
      expect.objectContaining({id:"p1",kind:"paid",currency:"MYR",units:2,revenueCents:17800}),
    ]);
  });

  it("admin analytics counts free orders as orders, not captured live-money revenue", () => {
    const admin = readFileSync("src/lib/store-admin.functions.ts", "utf8");
    expect(admin).toContain("calculateStoreAnalyticsRevenue(");
    const live = admin.slice(admin.indexOf("const live = {"));
    expect(live.slice(0, 500)).toContain("orders: currentOrders.length");
    expect(live.slice(0, 500)).toContain("paid: currentRevenueOrders.length");
    expect(live.slice(0, 500)).toContain("revenue_cents: currentGmv");
    expect(admin).toContain('order.payment_mode !== "free" && order.payment_mode !== "sandbox"');
  });

  it("store-brain query carries payment_mode so the exclusion is possible", () => {
    const brain = readFileSync("src/lib/store-brain-insights.server.ts", "utf8");
    const read = brain.slice(brain.indexOf('.from("orders")'), brain.indexOf('.from("orders")') + 400);
    expect(read).toContain("payment_mode");
    // SF09 sandbox filter must stay intact for the units query.
    expect(read).toContain('.or("payment_mode.is.null,payment_mode.neq.sandbox")');
  });

  it("admin.orders list keeps free orders (the list query is not filtered by mode)", () => {
    const src = readFileSync("src/routes/admin.orders.tsx", "utf8");
    expect(src).toContain("<OrderFreeChip order={o} />");
    // Revenue shown excludes free; the row itself still renders.
    expect(src).toContain("if (orderIsFree(o)) continue;");
  });
});
