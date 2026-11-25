import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  buildStoreAnalyticsFunnel,
  buildStoreAnalyticsMetrics,
  projectStoreAnalyticsFinance,
} from "@/lib/store-analytics-report";

const fixture = vi.hoisted(() => ({
  data: undefined as unknown,
  search: { range: "7d", mode: "live", currency: undefined as string | undefined },
  navigate: vi.fn(),
  fetch: vi.fn(),
  error: null as Error | null,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options, useSearch: () => fixture.search }),
  useNavigate: () => fixture.navigate,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => fixture.fetch }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: fixture.data,
    isLoading: false,
    error: fixture.error,
    refetch: vi.fn(),
    dataUpdatedAt: Date.now(),
    isFetching: false,
  }),
}));
vi.mock("@/lib/store-admin.functions", () => ({ getStoreAnalytics: vi.fn() }));
vi.mock("@/components/admin/StoreLiveView", () => ({
  StoreLiveView: () => <div>Current store activity map</div>,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { Route } from "@/routes/admin.store.analytics";
const Page = (Route as unknown as { options: { component: React.ComponentType } }).options
  .component;

function report(currency?: string) {
  const current = ["MYR", "USD"].map((value) => ({
    id: value,
    currency: value,
    payment_mode: "live",
    status: "paid",
    total_cents: 1000,
    created_at: "2026-11-24T04:00:00Z",
  }));
  const projection = projectStoreAnalyticsFinance(
    current,
    [],
    [],
    current.map((order) => ({
      id: `capture-${order.id}`,
      order_id: order.id,
      amount_cents: 1000,
      status: "succeeded",
      created_at: "2026-11-24T04:00:01Z",
    })),
    currency,
  );
  const metrics = buildStoreAnalyticsMetrics(
    projection,
    current.map((order) => ({
      id: `item-${order.id}`,
      order_id: order.id,
      product_title: "Training shirt",
      quantity: 1,
      unit_price_cents: 1000,
    })),
    true,
  );
  const events = buildStoreAnalyticsFunnel(
    [{ id: "view", name: "store_view", props: { mode: "live" }, created_at: "2026-11-24" }],
    [],
  );
  const emptyOrder = {
    orders: 0,
    paid: null,
    revenue_cents: null,
    currency: null,
    financial_state: "unavailable",
  };
  return {
    finance: projection.finance,
    funnel: events.funnel,
    versions: [],
    version_funnel: events.version_funnel,
    orders: {
      live: {
        orders: 2,
        paid: metrics.paid_revenue_orders,
        revenue_cents: metrics.gmv_cents,
        net_revenue_cents: metrics.net_gmv_cents,
        refund_cents: metrics.refund_cents,
        currency: projection.finance.currency,
        financial_state: projection.finance.state,
      },
      preview: emptyOrder,
      free: emptyOrder,
      unknown: emptyOrder,
    },
    guest_vs_authed: events.guest_vs_authed.live,
    metrics: {
      ...metrics,
      sparkline: [],
      low_stock: [],
      low_stock_total: 0,
      guest_registered: {
        state: "available",
        conversion_pct: null,
        registered_count: 0,
        total_guest_emails: 0,
      },
    },
  };
}
beforeEach(() => {
  fixture.data = report();
  fixture.error = null;
  fixture.search = { range: "7d", mode: "live", currency: undefined };
  fixture.navigate.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("R10 rendered dashboard currency and mode controls", () => {
  it("shows separate currency amounts and unavailable combined metrics", () => {
    render(<Page />);
    expect(screen.getByText(/Select a currency to view its financial metrics/)).toBeDefined();
    const table = screen.getByRole("table", { name: "Live finance by original currency" });
    expect(within(table).getAllByText("MYR 10.00")).toHaveLength(2);
    expect(within(table).getAllByText("USD 10.00")).toHaveLength(2);
    expect(document.body.textContent).not.toContain("RM 20.00");
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "free" })).toBeDefined();
    expect(screen.getByRole("button", { name: "unknown" })).toBeDefined();
  });

  it("selects a currency through the URL state and displays only that currency in KPI amounts", () => {
    fixture.data = report("USD");
    fixture.search.currency = "USD";
    render(<Page />);
    expect(screen.getByRole("heading", { name: "Captured live sales · USD" })).toBeDefined();
    expect(document.body.textContent).not.toContain("+100% vs prev");
    expect(document.body.textContent).toContain("N/A");
    fireEvent.change(screen.getByRole("combobox", { name: "Report currency" }), {
      target: { value: "MYR" },
    });
    const navigation = fixture.navigate.mock.calls[0][0] as {
      search: (previous: object) => { currency: string };
    };
    expect(navigation.search(fixture.search).currency).toBe("MYR");
  });

  it("downloads the selected currency and null-safe report state through the actual export button", async () => {
    fixture.data = report("USD");
    fixture.search.currency = "USD";
    let captured: Blob | undefined;
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL(blob: Blob) {
          captured = blob;
          return "blob:analytics-test";
        }
        static revokeObjectURL() {
          /* the export must revoke its own URL */
        }
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<Page />);
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(captured).toBeDefined();
    const csv = await captured!.text();
    expect(csv).toContain(',1000,"USD","reconciled",1000,0,"order_creation_cohort"');
    expect(csv).not.toContain('"CURRENCY"');
  });

  it("does not show live-money KPIs under the free or unknown event tabs", () => {
    fixture.search.mode = "free";
    render(<Page />);
    expect(screen.queryByTestId("analytics-finance-context")).toBeNull();
    expect(screen.queryByText("GMV (Gross)")).toBeNull();
  });

  it("hides stale monetary figures and disables export when a source read fails", () => {
    fixture.data = report("USD");
    fixture.error = new Error("Store captured-payments read failed");
    render(<Page />);
    expect(screen.getByTestId("store-analytics-unavailable")).toBeDefined();
    expect(screen.queryByText("GMV (Gross)")).toBeNull();
    expect((screen.getByRole("button", { name: "Export CSV" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
