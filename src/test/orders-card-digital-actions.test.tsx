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

/**
 * The `Link` double builds the href from `to` + `search` the way the real
 * router does, and stamps `data-router-link` so a test can tell a CLIENT-SIDE
 * route from a raw `<a href>`. That distinction is the whole point of review
 * finding IMPORTANT B: inside the Capacitor webview a raw anchor cold-boots
 * the SPA instead of routing, and both render an identical href, so an href
 * assertion alone cannot catch the regression.
 */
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

/** Orders come from one query; the store WhatsApp number from another. */
let mockOrders: any[] = [];
let mockWhatsapp: string | null = null;
/** Review finding MINOR C: the number query has not answered yet. */
let mockWhatsappPending = false;

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    const key = Array.isArray(queryKey) ? queryKey[0] : queryKey;
    if (key === "store-whatsapp-number") {
      return mockWhatsappPending
        ? { data: undefined, isLoading: true, isPending: true, isFetched: false, isError: false, error: null }
        : {
            data: { whatsapp_number: mockWhatsapp },
            isLoading: false,
            isPending: false,
            isFetched: true,
            isError: false,
            error: null,
          };
    }
    return { data: mockOrders, isLoading: false, isError: false, error: null, refetch: vi.fn() };
  },
}));

/**
 * Review findings IMPORTANT A (round 1) and the round-2 Important: WhatsApp
 * must hand off through the phone-aware launcher that carries the watchdog.
 * `openExternal` is ALSO mocked so a regression back to it is observable as a
 * call on the wrong helper, not merely as a missing call on the right one.
 */
const openWhatsAppChatMock = vi.fn(() => ({ ok: true, method: "anchor" as const }));
const openExternalMock = vi.fn(() => ({ ok: true, method: "window_open" as const }));
vi.mock("@/lib/external-open", () => ({
  openWhatsAppChat: (...args: unknown[]) => (openWhatsAppChatMock as any)(...args),
  openExternal: (...args: unknown[]) => (openExternalMock as any)(...args),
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
// NOT mocked, on purpose. `getMyOrders` reduces each order's quote snapshot
// through this exact function before the response leaves the server, so the
// fixtures below are built with it rather than hand-written. That is what
// covers the server/client seam: rename the key or change the shape on either
// side and these tests fail, instead of production quietly rendering a blank
// status track. (It lives in its own module precisely so it is importable here
// — `orders.functions.ts` cannot be imported under happy-dom.)
import { quoteLinesForCard } from "@/lib/store/order-quote-lines";
import { LocaleStoreProvider } from "@/lib/i18n";

// C2-02 harness fix (pre-existing red at HEAD): the page reads `useI18n`, which
// throws outside the locale provider that the app mounts at the root (commit
// 0bf2fa9e0 made that a hard failure). The render wraps the page in the real provider.
const OrdersPageBody = (Route as any).component as React.ComponentType;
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

/**
 * Fixtures are FULL snapshots run through the real server reducer, so each one
 * is byte-for-byte what `getMyOrders` would put on the wire. The extra money
 * keys are here deliberately: if the reduction ever stopped dropping them, the
 * projection test fails; if it ever stopped KEEPING the two fulfilment keys,
 * these card tests fail.
 */
const cardLines = (lines: Array<Record<string, unknown>>) =>
  quoteLinesForCard({
    quote_hash: "e".repeat(64),
    currency: "MYR",
    grand_total_cents: 1900,
    lines,
  });

/** A paid PDF: stored as `product_kind: "power_up"` (inventory projection). */
const DOWNLOAD_LINES = cardLines([
  { product_kind: "power_up", delivery_method: "download", unit_price_cents: 1900 },
]);
const SHIPPING_LINES = cardLines([
  { product_kind: "physical", delivery_method: "shipping", unit_price_cents: 9900 },
]);
/** A real XP boost: same inventory kind as the PDF, different fulfilment. */
const UNLOCK_LINES = cardLines([
  { product_kind: "power_up", delivery_method: "account_unlock", unit_price_cents: 500 },
]);
/** An atom `resolveCapabilities` rejects -> `indeterminate` (Task 1, 491c5b016). */
const INDETERMINATE_LINES = cardLines([
  { product_kind: "power_up", delivery_method: "teleport" },
]);

beforeEach(() => {
  mockOrders = [];
  mockWhatsapp = null;
  mockWhatsappPending = false;
  openExternalMock.mockClear();
  openWhatsAppChatMock.mockClear();
});
afterEach(cleanup);

describe("Phase E Task 2 — order card tells the customer what they bought", () => {
  it("renders the order reference as a reference, with a leading #", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.getByText("#A099BD6D")).toBeTruthy();
  });

  it("a paid download-only order offers Download now -> /library", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const dl = screen.getByRole("link", { name: /download now/i });
    expect(dl.getAttribute("href")).toBe("/library");
  });

  it("a download-only order NEVER shows a shipping step (nothing ships)", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText(/check library/i)).toBeTruthy();
    expect(track.queryByText("Shipped")).toBeNull();
    expect(track.queryByText("Packed")).toBeNull();
    expect(track.queryByText("Delivered")).toBeNull();
  });

  it("a shipped physical order shows the shipping track and no download action", () => {
    mockOrders = [order({ status: "shipped", quote_lines: SHIPPING_LINES })];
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
    mockOrders = [order({ quote_lines: UNLOCK_LINES })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.queryByText("Shipped")).toBeNull();
    expect(track.queryByText("Delivered")).toBeNull();
    expect(track.queryByText(/ready to download/i)).toBeNull();
    expect(track.getByText(/check benefits/i)).toBeTruthy();
    // And it is not offered a download it does not have.
    expect(screen.queryByRole("link", { name: /download now/i })).toBeNull();
  });

  it("an order with NO commerce_quote keeps the parcel journey (pre-quote orders were merch)", () => {
    mockOrders = [order({ status: "shipped", quote_lines: null })];
    render(React.createElement(OrdersPage));
    expect(within(screen.getByTestId("order-status-track")).getByText("Shipped")).toBeTruthy();
  });

  it("a competition or entitlement-only row with no merchandise never gets parcel steps", () => {
    mockOrders = [order({ status: "paid", order_items: [], quote_lines: null, tracking_number: "FAKE-TRACK" })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText("Placed")).toBeTruthy();
    expect(track.getByText("Paid")).toBeTruthy();
    expect(track.queryByText("Packed")).toBeNull();
    expect(track.queryByText("Shipped")).toBeNull();
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
  });

  it("a missing merchandise row cannot produce a courier link from stale quote data", () => {
    mockOrders = [order({
      status: "shipped",
      order_items: [],
      quote_lines: SHIPPING_LINES,
      tracking_number: "STRAY-TRACK",
      tracking_url: "https://courier.example.com/track",
    })];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.queryByText("Shipped")).toBeNull();
    expect(screen.queryByRole("link", { name: /track shipment/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /copy tracking number/i })).toBeNull();
  });

  it("a cancelled order renders one terminal chip, not a fake progress track", () => {
    mockOrders = [order({ status: "cancelled", quote_lines: SHIPPING_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-status-terminal")).toBeTruthy();
    expect(screen.queryByTestId("order-status-track")).toBeNull();
  });

  it("offers Inquire on WhatsApp when the store has a number, prefilled with the ref", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const wa = screen.getByRole("link", { name: /inquire on whatsapp/i });
    const href = wa.getAttribute("href") ?? "";
    expect(href).toContain("60179242617");
    expect(decodeURIComponent(href)).toContain("#A099BD6D");
  });

  it("NEGATIVE CONTROL: no configured number -> no WhatsApp control at all", () => {
    mockWhatsapp = null;
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.queryByRole("link", { name: /inquire on whatsapp/i })).toBeNull();
  });

  it("a refund is requested through support, never a customer-triggered money mutation", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const refund = screen.getByRole("link", { name: /request a refund/i });
    expect(refund.getAttribute("href")).toContain("/settings/support/contact");
    expect(refund.getAttribute("href")).toContain(ORDER_ID);
  });
});

describe("IMPORTANT A (rounds 1+2): WhatsApp hands off through the launcher WITH the watchdog", () => {
  /**
   * Round 1: a raw `<a target="_blank">` on a custom scheme was a dead control
   * off-app. Round 2: routing it through `openExternal` fixed the ladder but
   * NOT the silence — `openExternal` has no visibility watchdog and no
   * fallback, so a webview that accepts the navigation without handing off
   * still left the customer with nothing. `openWhatsAppChat` carries both.
   */
  it("clicking it calls openWhatsAppChat with the phone URL, the inquiry text and the number", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));

    const wa = screen.getByRole("link", { name: /inquire on whatsapp/i });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    wa.dispatchEvent(event);

    expect(openWhatsAppChatMock).toHaveBeenCalledTimes(1);
    const [t, opts] = openWhatsAppChatMock.mock.calls[0] as unknown as [
      { url: string; message: string; phone: string },
      { context?: string },
    ];
    expect(t.url).toMatch(/^whatsapp:\/\/send\?phone=60179242617&text=/);
    expect(t.message).toContain("#A099BD6D");
    expect(t.phone).toBe("+60179242617");
    expect(opts?.context).toBe("order_inquiry");
    // The handler must stop the native navigation, or both paths fire.
    expect(event.defaultPrevented).toBe(true);
  });

  it("NEGATIVE CONTROL: it does NOT use openExternal, which has no watchdog", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    screen
      .getByRole("link", { name: /inquire on whatsapp/i })
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(openExternalMock).not.toHaveBeenCalled();
  });

  it("keeps a real href so long-press / open-in-new-tab still work", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(
      screen.getByRole("link", { name: /inquire on whatsapp/i }).getAttribute("href"),
    ).toMatch(/^whatsapp:\/\/send\?phone=/);
  });

  it("NEGATIVE CONTROL: no number configured -> the launcher is never reachable", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.queryByRole("link", { name: /inquire on whatsapp/i })).toBeNull();
    expect(openWhatsAppChatMock).not.toHaveBeenCalled();
    expect(openExternalMock).not.toHaveBeenCalled();
  });
});

describe("review round 1 — IMPORTANT B: support controls route, they do not cold-boot", () => {
  /**
   * Inside the Capacitor webview a plain `<a href>` reloads the whole SPA.
   * Both a Link and an anchor render the same href, so the test asserts the
   * marker the Link double stamps, not the href.
   */
  it("Request a refund is a router Link carrying the order and the topic", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const refund = screen.getByRole("link", { name: /request a refund/i });
    expect(refund.getAttribute("data-router-link")).toBe("true");
    const href = refund.getAttribute("href") ?? "";
    expect(href).toContain("/settings/support/contact");
    expect(href).toContain(`order=${ORDER_ID}`);
    expect(href).toContain("topic=refund");
  });

  it("Ask support is a router Link carrying the order and NO topic", () => {
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const ask = screen.getByRole("link", { name: /ask support about order #A099BD6D/i });
    expect(ask.getAttribute("data-router-link")).toBe("true");
    expect(ask.getAttribute("href")).toBe(
      `/settings/support/contact?order=${ORDER_ID}`,
    );
  });

  it("NEGATIVE CONTROL: the WhatsApp control is NOT a router link (it leaves the app)", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(
      screen
        .getByRole("link", { name: /inquire on whatsapp/i })
        .getAttribute("data-router-link"),
    ).toBeNull();
  });
});

describe("review round 1 — MINOR C: the action row does not pop in after the card is measured", () => {
  it("while the number query is unanswered, the row reserves its space instead of rendering short", () => {
    mockWhatsappPending = true;
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-actions-pending")).toBeTruthy();
    expect(screen.queryByTestId("order-actions")).toBeNull();
    // Nothing clickable may appear and then move.
    expect(screen.queryByRole("link", { name: /request a refund/i })).toBeNull();
  });

  it("CONTROL: once it answers, the real row replaces the reservation", () => {
    mockWhatsappPending = false;
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-actions")).toBeTruthy();
    expect(screen.queryByTestId("order-actions-pending")).toBeNull();
  });
});

describe("fix round 2 — the reservation matches the real row at 375px, by construction", () => {
  /**
   * Round 1 reserved ONE 36px line, but the real row was `flex-wrap`, and at
   * 375px four pills wrap to two or three lines depending on which ones show —
   * so the card still re-measured once. No fixed reservation can match a
   * flex-wrap row whose line count depends on label widths.
   *
   * The row is now a 2-column grid with FIXED-height rows, and the reservation
   * is the SAME grid with the SAME number of cells. Equal height then follows
   * from identical CSS and an identical cell count, not from pixel arithmetic
   * this suite cannot perform (happy-dom does no layout).
   *
   * UNVERIFIED: the pixel result. Only a real browser at 375px can prove the
   * labels fit their cells on one line.
   */
  const GRID = /\bgrid\b.*\bgrid-cols-2\b.*\bauto-rows-\[36px\]/;

  it("the settled row is a 2-column grid with fixed 36px rows", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-actions").className).toMatch(GRID);
  });

  it("the reservation uses the IDENTICAL grid classes", () => {
    mockWhatsappPending = true;
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const pending = screen.getByTestId("order-actions-pending").className;
    cleanup();
    mockWhatsappPending = false;
    mockWhatsapp = "+60179242617";
    render(React.createElement(OrdersPage));
    expect(screen.getByTestId("order-actions").className).toBe(pending);
  });

  it.each([
    ["paid download", "paid", () => DOWNLOAD_LINES, 4],
    ["paid parcel", "paid", () => SHIPPING_LINES, 3],
    ["pending", "pending", () => SHIPPING_LINES, 2],
  ] as const)(
    "%s: reserved cell count === settled control count when a number is configured (%#)",
    (_label, status, lines, expected) => {
      mockWhatsappPending = true;
      mockOrders = [order({ status, quote_lines: lines() })];
      render(React.createElement(OrdersPage));
      const reserved = screen.getByTestId("order-actions-pending").children.length;
      cleanup();
      mockWhatsappPending = false;
      mockWhatsapp = "+60179242617";
      mockOrders = [order({ status, quote_lines: lines() })];
      render(React.createElement(OrdersPage));
      const settled = screen.getByTestId("order-actions").children.length;
      expect(reserved).toBe(expected);
      expect(settled).toBe(expected);
    },
  );

  it("every control is a single fixed-height line (no label wrap inside a cell)", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const controls = Array.from(screen.getByTestId("order-actions").children);
    expect(controls.length).toBe(4);
    for (const c of controls) {
      expect(c.className).toMatch(/h-9/);
      expect(c.className).toMatch(/whitespace-nowrap/);
    }
  });

  it("reserved cells are inert: hidden from assistive tech, nothing focusable", () => {
    mockWhatsappPending = true;
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    const pending = screen.getByTestId("order-actions-pending");
    expect(pending.getAttribute("aria-hidden")).toBe("true");
    expect(pending.querySelectorAll("a,button,[tabindex]").length).toBe(0);
  });

  it("visible labels stay inside their accessible names (WCAG 2.5.3 label-in-name)", () => {
    mockWhatsapp = "+60179242617";
    mockOrders = [order({ quote_lines: DOWNLOAD_LINES })];
    render(React.createElement(OrdersPage));
    for (const c of Array.from(screen.getByTestId("order-actions").children)) {
      const visible = (c.textContent ?? "").trim();
      const name = c.getAttribute("aria-label") ?? "";
      expect(visible.length).toBeGreaterThan(0);
      expect(name.toLowerCase()).toContain(visible.toLowerCase());
    }
  });
});

describe("HEAD moved — an indeterminate delivery atom must not become a parcel promise", () => {
  /**
   * Task 1's fix round (491c5b016) delegated `lineDelivery` to
   * `resolveCapabilities` and added `indeterminate` for a line that DECLARED an
   * atom the resolver rejects. For such a line the money quote charged no
   * shipping (`commerceLineRequiresShipping` refused it) and
   * `mayMentionShipping` is false — so drawing Placed/Paid/Packed/Shipped/
   * Delivered would promise a parcel the customer was never charged to receive.
   */
  it("a line with an unrecognised delivery atom gets no delivery step at all", () => {
    mockOrders = [
      order({
        status: "paid",
        quote_lines: INDETERMINATE_LINES,
      }),
    ];
    render(React.createElement(OrdersPage));
    const track = within(screen.getByTestId("order-status-track"));
    expect(track.getByText("Placed")).toBeTruthy();
    expect(track.getByText("Paid")).toBeTruthy();
    expect(track.queryByText("Shipped")).toBeNull();
    expect(track.queryByText("Delivered")).toBeNull();
    expect(track.queryByText("Packed")).toBeNull();
    expect(track.queryByText(/ready to download/i)).toBeNull();
    expect(track.queryByText(/unlocked/i)).toBeNull();
  });
});

describe("OrderStatusTrack — accessible, and honest about terminal states", () => {
  it("paid is not proof of digital file delivery or XP grant", () => {
    render(
      React.createElement(OrderStatusTrack, {
        status: "paid",
        track: "download",
        orderRef: "#D1G1TAL",
      }),
    );
    expect(screen.getByLabelText("Paid — current step")).toBeTruthy();
    expect(screen.getByLabelText("Check library — upcoming")).toBeTruthy();
    expect(screen.queryByText(/ready to download/i)).toBeNull();
  });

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
  const SHORTCUTS = join(process.cwd(), "src/components/store/StoreHeaderShortcuts.tsx");
  const src = () => readFileSync(STOREFRONT, "utf8");
  const shortcuts = () => readFileSync(SHORTCUTS, "utf8");

  it("the storefront header renders the four real shortcuts", () => {
    expect(src()).toContain("<StoreHeaderShortcuts");
    expect(shortcuts()).toMatch(/to="\/library"/);
  });

  it("the library control has a visible label and explicit accessible name", () => {
    expect(shortcuts()).toMatch(/aria-label="My library"/);
    expect(shortcuts()).toMatch(/>Library<\/span>/);
  });

  it("guest library clicks route through the existing /library sign-in boundary", () => {
    // Guests see a named destination, never a dead disabled icon. /library
    // itself owns the user-only entitlement query and sign-in state.
    expect(shortcuts()).toContain('userSignedIn ? "Open owned digital downloads" : "Sign in to access your digital library"');
    expect(shortcuts()).toMatch(/to="\/library"/);
    expect(src()).toContain("userSignedIn={Boolean(user)}");
  });
});
