import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const fixture = vi.hoisted(() => ({ data: null as any, copy: vi.fn(async (_text: string) => true) }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: fixture.data, isLoading: false, isFetching: false, error: null, refetch: vi.fn() }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/lib/store-brain.functions", () => ({ getStoreBrainInsights: {} }));
vi.mock("@/lib/clipboard", () => ({ copyTextWithFallback: fixture.copy }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { Route } from "@/routes/admin.store.brain";
const Panel = (Route as unknown as { options: { component: React.ComponentType } }).options.component;
const window = {
  start: "2026-11-22T16:00:00.000Z", end: "2026-11-24T12:00:00.000Z",
  previousStart: "2026-11-15T16:00:00.000Z", previousEnd: "2026-11-17T12:00:00.000Z",
};
beforeEach(() => {
  fixture.copy.mockClear();
  fixture.data = {
    generatedAt: window.end, windowStart: window.start, windowEnd: window.end,
    dataIsLimited: false, revenueDeltaPct: null,
    kpi: { views: 0, addToCart: 0, checkoutStarts: 0, paidOrders: 0, revenueCents: null,
      currency: null, aovCents: null, conversionRate: null, cartConversion: null },
    finance: {
      state: "empty", reason: null, rows: [], window,
      sourceHealth: { orders: "complete", payments: "complete", refunds: "complete",
        currentOrders: 0, previousOrders: 0, explicitLiveOrders: 0, excludedSandboxOrders: 0,
        excludedFreeOrders: 0, unknownModeOrders: 0, unknownCurrencyOrders: 0 },
    },
    eventMoney: { rows: [], unknownCurrencyEvents: 0, previousUnknownCurrencyEvents: 0,
      invalidValueEvents: 0, previousInvalidValueEvents: 0, excludedUnknownMode: 0, previousExcludedUnknownMode: 0 },
    productLineHealth: { unknownModeOrders: 0, invalidLineCount: 0, unknownCurrencyOrders: 0,
      unresolvedProductLines: 0, ordersWithoutLines: 0 },
    viewEvidence: { unclassifiedViewEvents: 0 },
    topProducts: [], lowPerformers: [], wishlistDemand: [], experiments: [], dataSources: [],
    feed: { included: 0, skipped: [], available: true },
  };
});
afterEach(cleanup);

describe("Store Brain finance states and export parity", () => {
  it("renders complete empty without an invented currency total and copies the same evidence", async () => {
    render(<Panel />);
    expect(screen.getByRole("status").textContent).toContain("No currency total is inferred");
    expect(screen.queryByText("0.00 MYR")).toBeNull();
    expect(screen.getByText("Checkout-start events")).toBeTruthy();
    expect(screen.queryByText("Orders created")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(fixture.copy).toHaveBeenCalledOnce());
    const copied = fixture.copy.mock.calls[0][0];
    expect(copied).toContain("Finance state: empty");
    expect(copied).toContain("Source reads — orders: complete; payments: complete; refunds: complete");
    expect(copied).toContain("no currency total is inferred");
    expect(copied).not.toContain("0.00 MYR");
  });

  it("shows original-mode reconciliation instead of a plausible gross value", async () => {
    fixture.data.finance.state = "partial";
    fixture.data.finance.sourceHealth.unknownModeOrders = 1;
    fixture.data.finance.rows = [{
      currency: "MYR", state: "unavailable", reason: "original_payment_mode_unknown",
      grossCents: null, refundCents: null, netCents: null, paidOrders: null,
    }];
    render(<Panel />);
    expect(screen.getAllByRole("alert").some((node) => node.textContent?.includes("Verify the original payment mode"))).toBe(true);
    expect(screen.queryByText("Gross captured")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(fixture.copy).toHaveBeenCalledOnce());
    expect(fixture.copy.mock.calls[0][0]).toContain("MYR: unavailable. Verify the original payment mode");
  });

  it("keeps failed source population unavailable in the view and copied report", async () => {
    fixture.data.finance.state = "unavailable";
    fixture.data.finance.reason = "orders_read_incomplete";
    fixture.data.finance.sourceHealth.orders = "unavailable";
    fixture.data.finance.sourceHealth.explicitLiveOrders = null;
    fixture.data.finance.sourceHealth.unknownModeOrders = null;
    render(<Panel />);
    expect(screen.getAllByRole("alert").some((node) => node.textContent?.includes("could not be read completely"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Copy summary" }));
    await waitFor(() => expect(fixture.copy).toHaveBeenCalledOnce());
    expect(fixture.copy.mock.calls[0][0]).toContain("explicit live: unavailable");
    expect(fixture.copy.mock.calls[0][0]).toContain("unknown: unavailable");
  });
});
