vi.mock("@/hooks/use-customer-commerce-realtime", () => ({ useCustomerCommerceRealtime: () => undefined }));
vi.mock("@/components/orders/CustomerOrderNotes",()=>({CustomerOrderNotes:()=>null}));
/**
 * Spec 014 T-014-058 — customer order journey states (FR-228).
 *
 * `customer-store-five-states.test.tsx` asserts these states by reading the
 * SOURCE TEXT of orders.tsx. That proves the strings exist; it does not prove a
 * customer ever sees them, and it cannot fail when the render path is broken.
 * This test renders the real route component and asserts the DOM.
 *
 * The five states, and the defect each one guards against:
 *
 *   restricted  session lapsed        -> not a bare "no orders"
 *   loading     query in flight       -> skeleton, never an indefinite blank
 *   failed      query errored         -> "Couldn't load", NEVER an empty list
 *   empty       genuinely zero orders -> honest empty
 *   success     orders present        -> items, totals, tracking, support
 *
 * The failed/empty distinction is the one that matters most: an empty list on a
 * failed query tells a customer who has orders that they have none.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

// --- Router: render the real route component without a router -------------
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ ...opts, options: opts }),
  Link: ({ children, to, ...props }: any) => React.createElement("a", { href: to, ...props }, children),
}));

// --- Auth lapse: the restricted state is driven by this hook --------------
let mockLapsed = false;
vi.mock("@/lib/auth-lapse", () => ({
  useIsAuthLapsed: () => mockLapsed,
}));

// D-055 (2026-10-11): /orders now also shows the restricted state to a
// confirmed signed-out visitor, so these signed-in states need a signed-in user.
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true, actorRevision: 1 }),
}));

vi.mock("@/components/AuthLapseEmpty", () => ({
  AuthLapseEmpty: () =>
    React.createElement("div", { "data-testid": "auth-lapse-empty" }, "Sign in to continue"),
}));

// --- The query: each state is driven by this one hook ---------------------
type QueryState = { data: any; isLoading: boolean; isError: boolean; error: any };
let mockQuery: QueryState = { data: [], isLoading: false, isError: false, error: null };
const mockRefetch = vi.fn();

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ ...mockQuery, refetch: mockRefetch }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => (() => Promise.resolve([])) as any,
}));

vi.mock("@/lib/orders.functions", () => ({ getMyOrders: {} as any }));
// Phase E Task 2: /orders now also reads the store WhatsApp number so the
// order card can offer "Inquire on WhatsApp". It is a server fn, so it has
// to be mocked here for the same reason getMyOrders is — importing it for
// real drags createMiddleware into happy-dom.
vi.mock("@/lib/store-settings.functions", () => ({ getStoreWhatsappNumber: {} as any }));
vi.mock("@/lib/query-client", () => ({
  withAuthFallbackArray: (fn: any) => fn,
}));

// --- Children that fetch on their own: neutralise, they are not under test -
vi.mock("@/components/ReceiptStatusIndicator", () => ({
  ReceiptStatusIndicator: () => null,
}));
vi.mock("@/components/orders/OrderTimeline", () => ({
  OrderTimeline: ({ orderId }: any) =>
    React.createElement("div", { "data-testid": "order-timeline", "data-order-id": orderId }),
}));
vi.mock("@/components/staff/StaffOrderChip", () => ({ StaffOrderChip: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => React.createElement("button", { type: "button" }, "Back"),
}));
vi.mock("@/components/orders/OrderListSkeleton", () => ({
  OrderListSkeleton: () => React.createElement("div", { "data-testid": "orders-loading" }, "Loading"),
}));
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ tier: "pro", isResolved: true }),
}));
vi.mock("@/lib/store-pricing", () => ({
  computeCumulativeOrderSavings: () => ({ label: "You have saved", formattedAmount: "RM 42.00" }),
  formatPriceCents: (c: number, cur?: string) => `${cur ?? "MYR"} ${(c / 100).toFixed(2)}`,
}));
vi.mock("@/lib/shipping-carriers", () => ({
  summariseShipment: (o: any) =>
    o?.tracking_number
      ? { hasShipment: true, label: `Tracking ${o.tracking_number}`, trackingUrl: "https://track.example/x" }
      : { hasShipment: false },
}));

import { Route } from "@/routes/orders";
import { LocaleStoreProvider } from "@/lib/i18n";

// C2-02 harness fix (pre-existing red at HEAD): the page reads `useI18n`, which
// throws outside the locale provider the app mounts at the root (commit 0bf2fa9e0).
const OrdersPageBody = (Route as any).component as React.ComponentType;
const OrdersPage = () =>
  <LocaleStoreProvider initial="en"><OrdersPageBody /></LocaleStoreProvider>;

/** A paid order with tracking, as a real customer would see it. */
function paidOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    status: "shipped",
    payment_mode: "live",
    member_discount_cents: 125,
    currency: "MYR",
    total_cents: 15900,
    tracking_number: "TRK-9",
    order_items: [
      { id: "i1", quantity: 1, product_title: "Signal Jersey", variant_label: "M", unit_price_cents: 15900 },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  mockLapsed = false;
  mockQuery = { data: [], isLoading: false, isError: false, error: null };
  mockRefetch.mockClear();
});

afterEach(cleanup);

describe("T-014-058 /orders — the five journey states render in the DOM", () => {
  it("RESTRICTED: a lapsed session shows the sign-in affordance, not 'no orders'", () => {
    mockLapsed = true;
    // The query would have errored; the restricted state must win regardless.
    mockQuery = { data: undefined, isLoading: false, isError: true, error: new Error("401") };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-restricted")).toBeTruthy();
    expect(screen.getByTestId("auth-lapse-empty")).toBeTruthy();
    // The whole point: never claim they have no orders.
    expect(screen.queryByTestId("orders-empty")).toBeNull();
    expect(screen.queryByTestId("orders-failed")).toBeNull();
    expect(screen.queryByText(/don't have any orders/i)).toBeNull();
  });

  it("LOADING: an in-flight query shows the skeleton, never an indefinite blank or empty", () => {
    mockQuery = { data: undefined, isLoading: true, isError: false, error: null };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-loading")).toBeTruthy();
    expect(screen.queryByTestId("orders-empty")).toBeNull();
    expect(screen.queryByTestId("orders-success")).toBeNull();
  });

  it("FAILED: a query error says \"Couldn't load\", and NEVER renders an empty list", () => {
    mockQuery = { data: undefined, isLoading: false, isError: true, error: new Error("network down") };
    render(React.createElement(OrdersPage));

    const failed = screen.getByTestId("orders-failed");
    expect(failed).toBeTruthy();
    expect(failed.getAttribute("role")).toBe("alert");
    expect(screen.getByText(/couldn't load your orders/i)).toBeTruthy();
    expect(screen.queryByText(/network down/)).toBeNull();
    expect(screen.getByText(/check your connection and try again/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();

    // THE negative control for this task: an error must not read as "no orders".
    expect(screen.queryByTestId("orders-empty")).toBeNull();
    expect(screen.queryByText(/don't have any orders/i)).toBeNull();
  });

  it("FAILED: 'Try again' actually refetches", () => {
    mockQuery = { data: undefined, isLoading: false, isError: true, error: new Error("boom") };
    render(React.createElement(OrdersPage));

    screen.getByRole("button", { name: /try again/i }).click();
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it("EMPTY: zero orders is an honest empty state, with no success-only chrome", () => {
    mockQuery = { data: [], isLoading: false, isError: false, error: null };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-empty")).toBeTruthy();
    expect(screen.getByText(/don't have any orders yet/i)).toBeTruthy();
    expect(screen.queryByTestId("orders-success")).toBeNull();
    expect(screen.queryByTestId("orders-cumulative-savings")).toBeNull();
  });

  it("SUCCESS: orders render with items, totals, tracking, and a per-order timeline", () => {
    mockQuery = { data: [paidOrder()], isLoading: false, isError: false, error: null };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-success")).toBeTruthy();
    expect(screen.getByText(/Signal Jersey/)).toBeTruthy();
    expect(screen.getByText(/Tracking TRK-9/)).toBeTruthy();
    // The same amount legitimately appears twice: the line item and the total.
    expect(screen.getAllByText(/MYR 159\.00/).length).toBe(2);

    const timeline = screen.getByTestId("order-timeline");
    expect(timeline.getAttribute("data-order-id")).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");

    // Tracking must be a real, keyboard-reachable link.
    const track = screen.getByRole("link", { name: /track shipment for order/i });
    expect(track.getAttribute("href")).toBe("https://track.example/x");
    expect(track.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("SUCCESS: the customer savings figure renders when a tier resolves", () => {
    mockQuery = { data: [paidOrder()], isLoading: false, isError: false, error: null };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-cumulative-savings")).toBeTruthy();
    expect(screen.getByText(/You have saved/)).toBeTruthy();
  });

  it("SUCCESS: an order with no shipment renders no tracking row (no fabricated tracking)", () => {
    mockQuery = {
      data: [paidOrder({ status: "paid", tracking_number: null })],
      isLoading: false,
      isError: false,
      error: null,
    };
    render(React.createElement(OrdersPage));

    expect(screen.getByTestId("orders-success")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
  });

  it("SUPPORT: the orders surface offers a support affordance that is a real link", () => {
    mockQuery = { data: [paidOrder()], isLoading: false, isError: false, error: null };
    render(React.createElement(OrdersPage));

    const support = screen.getByRole("link", { name: /message support/i });
    expect(support.getAttribute("href")).toBe("/settings/support/contact");
  });
});
