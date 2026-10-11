/**
 * Phase E Task 2 — the customer order card.
 *
 * THE DEFECT (live, 2026-10-12, owner looked at /orders on ilwirsports.app)
 *
 * The order card rendered a bare 8-character id, a single lowercase status
 * word, and nothing else actionable. A customer who had paid for a PDF had:
 *   - no way to reach the file they bought (the library link sat at the very
 *     bottom of the page, under every order, and the store had no entry point
 *     to it at all),
 *   - no way to ask a human about the order,
 *   - no idea what "packed" or "pending_review" meant for their parcel.
 *
 * This file pins the rebuilt card:
 *   - the reference reads as a reference (`#A099BD6D`), not a raw id fragment
 *   - a download-only order offers "Download now" and NEVER shows a shipping
 *     step, because nothing about it ships
 *   - a physical order shows the shipping track and NOT a download action
 *   - a cancelled order shows one honest terminal chip, never a progress line
 *     that implies the order is still moving
 *   - the WhatsApp affordance appears only when a number is actually
 *     configured (negative control: no number -> no button, never a dead link)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ ...opts, options: opts }),
  Link: ({ children, to, ...props }: any) =>
    React.createElement("a", { href: to, ...props }, children),
}));

vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true }),
}));
vi.mock("@/components/AuthLapseEmpty", () => ({
  AuthLapseEmpty: () => React.createElement("div", null, "Sign in"),
}));

/** Orders come from one query; the store WhatsApp number from another. */
let mockOrders: any[] = [];
let mockWhatsapp: string | null = null;

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    const key = Array.isArray(queryKey) ? queryKey[0] : queryKey;
    if (key === "store-whatsapp-number") {
      return {
        data: { whatsapp_number: mockWhatsapp },
        isLoading: false,
        isError: false,
        error: null,
      };
    }
    return { data: mockOrders, isLoading: false, isError: false, error: null, refetch: vi.fn() };
  },
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => (() => Promise.resolve([])) as any,
}));

vi.mock("@/lib/orders.functions", () => ({ getMyOrders: {} as any }));
vi.mock("@/lib/store-settings.functions", () => ({ getStoreWhatsappNumber: {} as any }));
vi.mock("@/lib/query-client", () => ({ withAuthFallbackArray: (fn: any) => fn }));

vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/orders/OrderTimeline", () => ({ OrderTimeline: () => null }));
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
vi.mock("@/lib/shipping-carriers", () => ({
  summariseShipment: () => ({ hasShipment: false }),
}));

import { Route } from "@/routes/orders";
import { OrderStatusTrack } from "@/components/orders/OrderStatusTrack";

const OrdersPage = (Route as any).component as React.ComponentType;

const ORDER_ID = "a099bd6d-1111-2222-3333-444444444444";

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    status: "paid",
    currency: "MYR",
    total_cents: 1900,
    tracking_number: null,
    order_items: [
      {
        id: "i1",
        quantity: 1,
        product_title: "Match Prep PDF",
        variant_label: null,
        unit_price_cents: 1900,
      },
    ],
    ...overrides,
  };
}

/** A paid PDF: stored as `product_kind: "power_up"` (inventory projection). */
const DOWNLOAD_QUOTE = {
  lines: [{ product_kind: "power_up", delivery_method: "download" }],
};
const SHIPPING_QUOTE = {
  lines: [{ product_kind: "physical", delivery_method: "shipping" }],
};
/** A real XP boost: same inventory kind as the PDF, different fulfilment. */
const UNLOCK_QUOTE = {
  lines: [{ product_kind: "power_up", delivery_method: "account_unlock" }],
};

beforeEach(() => {
  mockOrders = [];
  mockWhatsapp = null;
});
afterEach(cleanup);

describe("Phase E Task 2 — order card tells the customer what they bought", () => {
  it("renders the order reference as a reference, with a leading #", () => {
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    expect(screen.getByText("#A099BD6D")).toBeTruthy();
  });

  it("a paid download-only order offers Download now -> /library", () => {
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    const dl = screen.getByRole("link", { name: /download now/i });
    expect(dl.getAttribute("href")).toBe("/library");
  });

  it("a download-only order NEVER shows a shipping step (nothing ships)", () => {
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText(/ready to download/i)).toBeTruthy();
    expect(track.queryByText("Shipped")).toBeNull();
    expect(track.queryByText("Packed")).toBeNull();
    expect(track.queryByText("Delivered")).toBeNull();
  });

  it("a shipped physical order shows the shipping track and no download action", () => {
    mockOrders = [order({ status: "shipped", commerce_quote: SHIPPING_QUOTE })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText("Shipped")).toBeTruthy();
    expect(track.getByText("Delivered")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /download now/i })).toBeNull();
  });

  it("an XP boost order is never shown a parcel journey either", () => {
    // The mirror image of the Task 1 defect: a PDF was called a boost, and a
    // boost would have been shown "Packed / Shipped / Delivered". Nothing
    // about an account unlock moves.
    mockOrders = [order({ commerce_quote: UNLOCK_QUOTE })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.queryByText("Shipped")).toBeNull();
    expect(track.queryByText("Delivered")).toBeNull();
    expect(track.queryByText(/ready to download/i)).toBeNull();
    expect(track.getByText(/unlocked/i)).toBeTruthy();
    // And it is not offered a download it does not have.
    expect(screen.queryByRole("link", { name: /download now/i })).toBeNull();
  });

  it("an order with NO commerce_quote keeps the parcel journey (pre-quote orders were merch)", () => {
    mockOrders = [order({ status: "shipped", commerce_quote: null })];
    render(React.createElement(OrdersPage));
    expect(within(screen.getByTestId("order-status-track")).getByText("Shipped")).toBeTruthy();
  });

  it("a cancelled order renders one terminal chip, not a fake progress track", () => {
    mockOrders = [order({ status: "cancelled", commerce_quote: SHIPPING_QUOTE })];
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-status-terminal")).toBeTruthy();
    expect(screen.queryByTestId("order-status-track")).toBeNull();
  });

  it("offers Inquire on WhatsApp when the store has a number, prefilled with the ref", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    const wa = screen.getByRole("link", { name: /inquire on whatsapp/i });
    const href = wa.getAttribute("href") ?? "";
    expect(href).toContain("60179242617");
    expect(decodeURIComponent(href)).toContain("#A099BD6D");
  });

  it("NEGATIVE CONTROL: no configured number -> no WhatsApp control at all", () => {
    mockWhatsapp = null;
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    expect(screen.queryByRole("link", { name: /inquire on whatsapp/i })).toBeNull();
  });

  it("a refund is requested through support, never a customer-triggered money mutation", () => {
    mockOrders = [order({ commerce_quote: DOWNLOAD_QUOTE })];
    render(React.createElement(OrdersPage));
    const refund = screen.getByRole("link", { name: /request a refund/i });
    expect(refund.getAttribute("href")).toContain("/settings/support/contact");
    expect(refund.getAttribute("href")).toContain(ORDER_ID);
  });
});

describe("OrderStatusTrack — accessible, and honest about terminal states", () => {
  it("exposes the steps as a labelled list", () => {
    render(
      React.createElement(OrderStatusTrack, {
        status: "paid",
        track: "shipping",
        orderRef: "#A099BD6D",
      }),
    );
    const list = screen.getByRole("list", { name: /progress/i });
    expect(within(list).getAllByRole("listitem").length).toBe(5);
  });

  it("marks the reached step as current and later steps as upcoming", () => {
    render(
      React.createElement(OrderStatusTrack, {
        status: "paid",
        track: "shipping",
        orderRef: "#A099BD6D",
      }),
    );
    expect(screen.getByLabelText("Paid — current step")).toBeTruthy();
    expect(screen.getByLabelText("Placed — done")).toBeTruthy();
    expect(screen.getByLabelText("Shipped — upcoming")).toBeTruthy();
  });

  it.each(["cancelled", "refunded", "abandoned"])(
    "%s renders a terminal chip and no track",
    (status) => {
      render(
        React.createElement(OrderStatusTrack, {
          status,
          track: "shipping",
          orderRef: "#A099BD6D",
        }),
      );
      expect(screen.getByTestId("order-status-terminal")).toBeTruthy();
      expect(screen.queryByRole("list")).toBeNull();
    },
  );
});

describe("the store must have an entry point to the library", () => {
  /**
   * HONEST LIMITATION: static source assertion, the same shape as
   * `storefront-wishlist-reachable.test.ts`. Rendering the whole storefront
   * tree in happy-dom to click one link costs far more than it proves. This
   * fails if the link is removed or reverted to a handler-less control — the
   * regression that matters — but it does not prove the click navigates.
   */
  const STOREFRONT = join(process.cwd(), "src/components/store/Storefront.tsx");
  const src = () => readFileSync(STOREFRONT, "utf8");

  it("the storefront header links to /library", () => {
    expect(src()).toMatch(/to="\/library"/);
  });

  it("the library control is labelled 'My library'", () => {
    expect(src()).toMatch(/My library/);
  });

  it("it is shown to signed-in users only (a guest has no library)", () => {
    // The link sits behind the same `user` check the component already reads.
    expect(src()).toMatch(/user\s*&&[\s\S]{0,400}to="\/library"/);
  });
});
