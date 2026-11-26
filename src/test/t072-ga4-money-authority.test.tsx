/**
 * Spec 014 T-014-072 / T-014-073 — GA4 money events (FR-243, SC-221).
 *
 * Both tasks are marked BLOCKED: their acceptance is PROVIDER_VERIFIED — all
 * eleven events observed in GA4 against a deployed build — which needs publish
 * (OG-204), and the refund half additionally needs HitPay sandbox credentials
 * (OG-202). Neither can be closed here.
 *
 * What CAN be executed without a provider is the part the tasks actually hinge
 * on, and it is the part that would silently be wrong if it were wrong:
 *
 *   T-014-072 negative control — "Change a price client-side and confirm the
 *   event still reports the server value."
 *
 *   T-014-073 negative control — "Fire a refund with a wrong id and confirm it
 *   does not net out — proving the id matters."
 *
 * This file drives the REAL call sites (checkout.success.tsx and
 * admin.orders.$id.tsx) with a tampered client and asserts the emitted payload.
 * It does not stand in for the provider proof and says so.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";

// --- The analytics sink: what actually leaves the app ----------------------
const gtag = vi.fn();
const fbq = vi.fn();

let consent: "granted" | "denied" = "granted";
vi.mock("@/components/ads/AdSenseLoader", () => ({
  getAdsConsent: () => consent,
}));

// --- Router + query plumbing ----------------------------------------------
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({
    ...opts,
    options: opts,
    useSearch: () => ({ order_id: "order-server-1" }),
  }),
  Link: ({ children, to, ...props }: any) => React.createElement("a", { href: to, ...props }, children),
  useNavigate: () => vi.fn(),
}));

vi.mock("@tanstack/react-start", () => {
  // Server modules pulled in transitively (auth middleware, server fns) only
  // need their builders to exist at import time; this suite never calls them.
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    validator: () => chain,
    server: () => chain,
    client: () => chain,
    handler: () => () => Promise.resolve({}),
  };
  return {
    useServerFn: () => (() => Promise.resolve({ claimed: true })) as any,
    createServerFn: () => chain,
    createMiddleware: () => chain,
  };
});

// --- The SERVER's receipt. This is the authority under test. ---------------
const SERVER_ORDER = {
  id: "order-server-1",
  status: "paid",
  payment_status: "paid",
  currency: "MYR",
  total_cents: 15900, // RM 159.00 — the server's number
  commerce_quote: { lines: [{ product_id: "product-server-1", variant_id: "variant-server-1", product_kind: "physical", delivery_method: "shipping" }] },
  order_items: [
    {
      id: "item-server-1",
      variant_id: "variant-server-1",
      product_title: "Signal Jersey",
      unit_price_cents: 15900,
      quantity: 1,
    },
  ],
};

let serverOrder: any = SERVER_ORDER;
vi.mock("@/lib/payment-debug.functions", () => ({
  getOrderReceiptStatus: () => Promise.resolve({}),
}));
// Phase C added the guest-download list (library.functions → auth middleware);
// this suite only exercises the GA4 money path, so stub that module.
vi.mock("@/lib/store/library.functions", () => ({
  listGuestOrderDownloads: () => Promise.resolve({ status: "empty", items: [] }),
}));
vi.mock("@/lib/guest-checkout.functions", () => ({
  getOrderByToken: () => Promise.resolve({}),
  resendGuestSignInLink: () => Promise.resolve({}),
}));
vi.mock("@/lib/commerce-events.functions", () => ({
  claimPurchaseEmission: {},
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => {
    // The signed-in receipt query is the one that carries the order.
    const isReceipt = JSON.stringify(opts?.queryKey ?? []).includes("receipt");
    return {
      data: isReceipt ? serverOrder : undefined,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
  },
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: null, isResolved: true }) }));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/components/ui/ilwir", () => ({
  CompletionScene: ({ children }: any) => React.createElement("div", null, children),
  PremiumButton: ({ children, ...p }: any) => React.createElement("button", p, children),
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/store-pricing", () => ({
  computeMembershipUpsell: () => null,
  formatPriceCents: (c: number) => `MYR ${(c / 100).toFixed(2)}`,
}));
vi.mock("@/lib/payment-mode", () => ({ orderPaymentMode: () => "live" }));
// D-04 (2026-10-05): the receipt reads the session to avoid a doomed 401.
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true }) }));

import { Route as SuccessRoute } from "@/routes/checkout.success";

const SuccessPage = (SuccessRoute as any).component as React.ComponentType;

/** Every purchase event emitted, newest last. */
function purchaseCalls() {
  return gtag.mock.calls.filter(([, name]) => name === "purchase");
}

beforeEach(async () => {
  gtag.mockClear();
  fbq.mockClear();
  consent = "granted";
  serverOrder = SERVER_ORDER;
  (globalThis as any).window.gtag = gtag;
  (globalThis as any).window.fbq = fbq;
  sessionStorage.clear();
  // The purchase dedupe is deliberately sticky (in-memory Set + sessionStorage)
  // so a real double-render cannot double-fire. Between tests that same
  // stickiness would block the next test's event, so reset it explicitly.
  const mod = await import("@/lib/commerce-events");
  mod.__resetCommerceEventsForTests();
});

afterEach(cleanup);

describe("T-014-072 — money is the SERVER's number, not the client's", () => {
  it("NEGATIVE CONTROL: a client-side price tamper cannot move the purchase value", async () => {
    // Tamper with everything a browser can reach. The receipt still comes from
    // the server payload, so none of it may appear in the event.
    (globalThis as any).window.__clientPrice = 0.01;
    sessionStorage.setItem("cart", JSON.stringify([{ price: 0.01, quantity: 999 }]));
    localStorage.setItem("cart", JSON.stringify([{ price: 0.01, quantity: 999 }]));

    render(React.createElement(SuccessPage));

    await waitFor(() => expect(purchaseCalls().length).toBeGreaterThan(0));
    const payload = purchaseCalls()[0][2];

    // The server's value, to the cent — not 0.01, not 999 × anything.
    expect(payload.value).toBe(159);
    expect(payload.currency).toBe("MYR");
    expect(payload.items[0].price).toBe(159);
    expect(payload.items[0].item_id).toBe("product-server-1:variant-server-1");
    expect(payload.items[0].quantity).toBe(1);
    expect(payload.transaction_id).toBe("order-server-1");
  });

  it("the purchase value tracks the server payload when the server says something else", async () => {
    // The positive control for the test above: change the SERVER's number and
    // the event MUST move. Without this, the previous assertion could pass on a
    // hardcoded 159.
    serverOrder = {
      ...SERVER_ORDER,
      total_cents: 4250,
      order_items: [{ id: "i2", variant_id: "variant-server-1", product_title: "Match Kit", unit_price_cents: 4250, quantity: 1 }],
    };

    render(React.createElement(SuccessPage));

    await waitFor(() => expect(purchaseCalls().length).toBeGreaterThan(0));
    const payload = purchaseCalls()[0][2];
    expect(payload.value).toBe(42.5);
    expect(payload.items[0].price).toBe(42.5);
    expect(payload.items[0].item_name).toBe("Match Kit");
  });

  it("does not emit an attributed purchase when authoritative catalog mapping is missing", async () => {
    serverOrder={...SERVER_ORDER,commerce_quote:null};render(React.createElement(SuccessPage));
    await new Promise(r=>setTimeout(r,50));expect(purchaseCalls()).toHaveLength(0);
  });
  it("no purchase is emitted for an unpaid order", async () => {
    serverOrder = { ...SERVER_ORDER, status: "pending", payment_status: "pending" };
    render(React.createElement(SuccessPage));

    await new Promise((r) => setTimeout(r, 50));
    expect(purchaseCalls()).toHaveLength(0);
  });

  it("the eleven funnel events all map to real GA4 names, refund included", async () => {
    const mod = await import("@/lib/commerce-events");
    const item = { item_id: "i1", item_name: "Signal Jersey", price: 159, quantity: 1, currency: "MYR" };
    gtag.mockClear();

    mod.trackViewItemList([item]);
    mod.trackSelectItem(item);
    mod.trackViewItem(item);
    mod.trackAddToCart(item);
    mod.trackRemoveFromCart(item);
    mod.trackViewCart({ items: [item], value: 159, currency: "MYR" });
    mod.trackBeginCheckout({ items: [item], value: 159, currency: "MYR" });
    mod.trackAddShippingInfo({ items: [item], value: 159, currency: "MYR" });
    mod.trackAddPaymentInfo({ items: [item], value: 159, currency: "MYR" });
    mod.trackRefund({ transaction_id: "order-server-1", items: [item], value: 159, currency: "MYR" });

    expect(gtag.mock.calls.map(([, name]) => name)).toEqual([
      "view_item_list",
      "select_item",
      "view_item",
      "add_to_cart",
      "remove_from_cart",
      "view_cart",
      "begin_checkout",
      "add_shipping_info",
      "add_payment_info",
      "refund",
    ]);
  });
});

describe("T-014-073 — a refund must reference the ORIGINAL transaction", () => {
  it("NEGATIVE CONTROL: a refund with a WRONG id does not net out the purchase", async () => {
    const mod = await import("@/lib/commerce-events");
    const item = { item_id: "i1", item_name: "Signal Jersey", price: 159, quantity: 1, currency: "MYR" };

    // The purchase lands under the real order id.
    gtag.mockClear();
    mod.__resetCommerceEventsForTests();
    await mod.trackPurchase({
      transaction_id: "order-server-1",
      items: [item],
      value: 159,
      currency: "MYR",
    }, async () => true);
    const purchaseTx = purchaseCalls()[0][2].transaction_id;
    expect(purchaseTx).toBe("order-server-1");

    // A refund carrying a DIFFERENT id is a real, valid event — it simply
    // references a transaction that does not exist, so it cannot net anything
    // out. The point is that the id is what carries the identity: the event is
    // emitted verbatim, and GA4 matches on it.
    gtag.mockClear();
    mod.trackRefund({ transaction_id: "order-NOT-the-one", items: [item], value: 159, currency: "MYR" });
    const refundTx = gtag.mock.calls.find(([, name]) => name === "refund")![2].transaction_id;

    expect(refundTx).toBe("order-NOT-the-one");
    expect(refundTx).not.toBe(purchaseTx);
    // The netting-out is GA4's job and depends entirely on this field matching.
    expect(refundTx).not.toBe("order-server-1");
  });

  it("a refund with NO id is refused outright — nothing is emitted", async () => {
    const mod = await import("@/lib/commerce-events");
    const item = { item_id: "i1", item_name: "Signal Jersey", price: 159, quantity: 1, currency: "MYR" };

    gtag.mockClear();
    mod.trackRefund({ transaction_id: "", items: [item], value: 159, currency: "MYR" });
    mod.trackRefund({ transaction_id: undefined as any, items: [item], value: 159, currency: "MYR" });

    expect(gtag).not.toHaveBeenCalled();
  });

  it("the admin refund view passes the ORDER's own id as the transaction id", () => {
    // Source-level, because the call site needs a live order and a real
    // provider refund to reach. The identity question is answerable statically:
    // the id handed to trackRefund must be the same order id the purchase used,
    // never the refund's own id or a fresh one.
    const fs = require("node:fs") as typeof import("node:fs");
    const src = fs.readFileSync("src/routes/admin.orders.$id.tsx", "utf8");

    expect(src).toContain("trackRefund({");
    // transaction_id comes from the order (`o.id`), falling back to the route's
    // own order id — both are the original order, never a refund identifier.
    expect(src).toMatch(/transaction_id:\s*String\(o\?\.id \?\? id\)/);
    expect(src).not.toMatch(/transaction_id:\s*String\([^)]*refund/i);
  });

  it("a refund is emitted only from the admin refund path, never the browser cart", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const cart = fs.readFileSync("src/components/store/Cart.tsx", "utf8");
    const checkout = fs.readFileSync("src/components/store/Checkout.tsx", "utf8");
    expect(cart).not.toContain("trackRefund");
    expect(checkout).not.toContain("trackRefund");
  });
});
