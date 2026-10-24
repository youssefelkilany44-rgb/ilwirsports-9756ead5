/**
 * 022 / C2-02 — the customer order card tells the truth about parcels.
 *
 * Owner screenshot 2026-10-24, /orders: a DIGITAL order ("[QA] Free Dua Card
 * (PDF)", Ready to download) showed a courier card with a TRACK button and a
 * timeline with Packed / Shipped / Delivered. This file pins the rebuilt card:
 *   - the courier card needs a physical line AND a tracking number
 *   - TRACK renders only for a valid https courier link; otherwise the number
 *     is shown with a copy control (never a dead or unsafe link)
 *   - a digital-only order gets no shipping steps and no parcel timeline
 *   - a mixed order shows its parcel lines and its digital lines in two sections
 *
 * Evidence class: LOCAL_TESTED (rendered with mocked data; not a live page).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ ...opts, options: opts }),
  Link: ({ children, to, search, ...props }: any) => {
    const qs = search
      ? new URLSearchParams(
          Object.entries(search).filter(([, v]) => v != null) as [string, string][],
        ).toString()
      : "";
    return React.createElement(
      "a",
      { href: qs ? `${to}?${qs}` : to, "data-router-link": "true", ...props },
      children,
    );
  },
}));

vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true }),
}));
vi.mock("@/components/AuthLapseEmpty", () => ({
  AuthLapseEmpty: () => React.createElement("div", null, "Sign in"),
}));

let mockOrders: any[] = [];

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    const key = Array.isArray(queryKey) ? queryKey[0] : queryKey;
    if (key === "store-whatsapp-number") {
      return { data: { whatsapp_number: null }, isLoading: false, isPending: false, isFetched: true, isError: false, error: null };
    }
    return { data: mockOrders, isLoading: false, isError: false, error: null, refetch: vi.fn() };
  },
}));

vi.mock("@/lib/external-open", () => ({
  openWhatsAppChat: vi.fn(),
  openExternal: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => (() => Promise.resolve([])) as any,
}));
vi.mock("@/lib/orders.functions", () => ({ getMyOrders: {} as any }));
vi.mock("@/lib/store-settings.functions", () => ({ getStoreWhatsappNumber: {} as any }));
vi.mock("@/lib/query-client", () => ({ withAuthFallbackArray: (fn: any) => fn }));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));

/** Records the props the card hands the timeline, so the digital rule is observable. */
const timelineCalls = vi.hoisted(() => [] as Array<{ orderId: string; parcel?: boolean }>);
vi.mock("@/components/orders/OrderTimeline", () => ({
  OrderTimeline: (props: { orderId: string; parcel?: boolean }) => {
    timelineCalls.push(props);
    return null;
  },
}));

vi.mock("@/components/staff/StaffOrderChip", () => ({ StaffOrderChip: () => null }));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => React.createElement("button", { type: "button" }, "Back"),
}));
vi.mock("@/components/orders/OrderListSkeleton", () => ({
  OrderListSkeleton: () => React.createElement("div", null, "Loading"),
}));
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ tier: null, isResolved: false }),
}));
vi.mock("@/lib/store-pricing", () => ({
  computeCumulativeOrderSavings: () => null,
  formatPriceCents: (c: number, cur?: string) => `${cur ?? "MYR"} ${(c / 100).toFixed(2)}`,
}));

import { Route } from "@/routes/orders";
import { quoteLinesForCard } from "@/lib/store/order-quote-lines";
import { LocaleStoreProvider } from "@/lib/i18n";

const OrdersPageBody = (Route as any).component as React.ComponentType;
/** The page reads `useI18n`, which throws outside the locale provider the app mounts at the root. */
const OrdersPage = () =>
  <LocaleStoreProvider initial="en"><OrdersPageBody /></LocaleStoreProvider>;
const ORDER_ID = "a099bd6d-1111-2222-3333-444444444444";

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    status: "paid",
    currency: "MYR",
    total_cents: 1900,
    tracking_number: null,
    carrier: null,
    tracking_url: null,
    quote_lines: null,
    order_items: [],
    ...overrides,
  };
}

const cardLines = (lines: Array<Record<string, unknown>>) =>
  quoteLinesForCard({ quote_hash: "e".repeat(64), currency: "MYR", grand_total_cents: 1900, lines });

const DOWNLOAD_LINES = cardLines([{ product_kind: "power_up", delivery_method: "download", unit_price_cents: 1900 }]);
const SHIPPING_LINES = cardLines([{ product_kind: "physical", delivery_method: "shipping", unit_price_cents: 9900 }]);
const MIXED_LINES = cardLines([
  { product_kind: "physical", delivery_method: "shipping", unit_price_cents: 9900 },
  { product_kind: "power_up", delivery_method: "download", unit_price_cents: 1900 },
]);

/** The server attaches each item's own delivery (C2-02); the card reads `fulfilment`. */
const pdfItem = { id: "i-pdf", quantity: 1, product_title: "[QA] Free Dua Card (PDF)", variant_label: null, unit_price_cents: 1900, fulfilment: "download" };
const jerseyItem = { id: "i-jersey", quantity: 1, product_title: "Signal Jersey", variant_label: "M", unit_price_cents: 9900, fulfilment: "shipping" };

beforeEach(() => {
  mockOrders = [];
  timelineCalls.length = 0;
});
afterEach(cleanup);

describe("C2-02 — a digital-only order never shows a parcel", () => {
  it("NEGATIVE CONTROL: a PDF order with a stray QA tracking number shows no courier card and no TRACK link", () => {
    mockOrders = [
      order({
        status: "paid",
        quote_lines: DOWNLOAD_LINES,
        tracking_number: "QAD3TRACK0001",
        carrier: "QA Courier (sandbox)",
        tracking_url: "https://tracking.example.com/QAD3TRACK0001",
        order_items: [pdfItem],
      }),
    ];
    render(React.createElement(OrdersPage));
    expect(screen.queryByText(/QAD3TRACK0001/)).toBeNull();
    expect(screen.queryByText(/QA Courier/)).toBeNull();
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /copy tracking number/i })).toBeNull();
  });

  it("shows the download stepper, and the timeline is told the order is not a parcel", () => {
    mockOrders = [order({ status: "paid", quote_lines: DOWNLOAD_LINES, order_items: [pdfItem] })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText(/ready to download/i)).toBeTruthy();
    expect(track.queryByText("Shipped")).toBeNull();
    expect(timelineCalls.at(-1)?.parcel).toBe(false);
  });
});

describe("C2-02 — a physical order's courier card", () => {
  it("shows the number and a TRACK link to a valid https courier page", () => {
    mockOrders = [
      order({
        status: "shipped",
        quote_lines: SHIPPING_LINES,
        tracking_number: "630123456789",
        carrier: "J&T Express",
        tracking_url: "https://www.jtexpress.my/track?awb=630123456789",
        order_items: [jerseyItem],
      }),
    ];
    render(React.createElement(OrdersPage));
    const link = screen.getByRole("link", { name: /track shipment for order/i });
    expect(link.getAttribute("href")).toBe("https://www.jtexpress.my/track?awb=630123456789");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(/630123456789/)).toBeTruthy();
    expect(timelineCalls.at(-1)?.parcel).toBe(true);
  });

  it.each([
    ["an http link", "http://www.jtexpress.my/track?awb=630123456789"],
    ["a placeholder example.com link", "https://tracking.example.com/630123456789"],
    ["no link at all", null],
  ])("NEGATIVE CONTROL: %s shows the number with a copy control and no TRACK link", (_name, trackingUrl) => {
    mockOrders = [
      order({
        status: "shipped",
        quote_lines: SHIPPING_LINES,
        tracking_number: "630123456789",
        carrier: "J&T Express",
        tracking_url: trackingUrl,
        order_items: [jerseyItem],
      }),
    ];
    render(React.createElement(OrdersPage));
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
    expect(screen.getByText(/630123456789/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /copy tracking number/i })).toBeTruthy();
  });

  it("a physical order with no tracking number shows no courier card at all", () => {
    mockOrders = [order({ status: "packed", quote_lines: SHIPPING_LINES, order_items: [jerseyItem] })];
    render(React.createElement(OrdersPage));
    expect(screen.queryByRole("button", { name: /copy tracking number/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
  });
});

describe("C2-02 — a mixed order shows each line in its own section", () => {
  it("splits the parcel lines from the digital lines", () => {
    mockOrders = [
      order({
        status: "paid",
        quote_lines: MIXED_LINES,
        tracking_number: "630123456789",
        carrier: "J&T Express",
        tracking_url: "https://www.jtexpress.my/track?awb=630123456789",
        order_items: [jerseyItem, pdfItem],
      }),
    ];
    render(React.createElement(OrdersPage));
    const parcel = within(screen.getByLabelText("Parcel items"));
    expect(parcel.getByText(/Signal Jersey/)).toBeTruthy();
    expect(parcel.queryByText(/Dua Card/)).toBeNull();
    const digital = within(screen.getByLabelText("Digital and other items"));
    expect(digital.getByText(/Dua Card/)).toBeTruthy();
    expect(digital.queryByText(/Signal Jersey/)).toBeNull();
    expect(timelineCalls.at(-1)?.parcel).toBe(true);
  });

  it("a single-kind order keeps one plain list, with no sections", () => {
    mockOrders = [order({ status: "paid", quote_lines: DOWNLOAD_LINES, order_items: [pdfItem] })];
    render(React.createElement(OrdersPage));
    expect(screen.queryByLabelText("Parcel items")).toBeNull();
    expect(screen.queryByLabelText("Digital and other items")).toBeNull();
  });
});
