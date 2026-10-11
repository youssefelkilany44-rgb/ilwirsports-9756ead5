/**
 * Phase E Task 1 — fulfilment truth (digital vs physical) across the
 * post-payment journey.
 *
 * Root cause this file pins: `orders.commerce_quote.lines[].product_kind` is an
 * INVENTORY projection (`physical | power_up`) written by
 * `commerce-quote.server.ts:quoteLineKind`. Every non-physical catalogue kind
 * — a `digital_download` PDF included — is stored as `power_up`. The real
 * fulfilment travels on `delivery_method`. Downstream code that read
 * `product_kind === "power_up"` as "this is an XP boost" therefore told a
 * customer who bought a PDF on the live site "Activating your XP boost…"
 * (live orders 08a3e917 paid, a099bd6d free).
 *
 * The tests below drive the REAL surfaces:
 *   - the pure resolver (`src/lib/store/order-fulfilment.ts`)
 *   - the signed-in receipt page (`routes/checkout.success.tsx`)
 *   - the receipt email (`lib/email-templates/order-receipt.tsx`)
 * each with a negative control, because a one-sided assertion here would pass
 * on a hardcoded answer.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";

import {
  lineDelivery,
  orderHasBoostLine,
  orderHasDownloadLine,
  orderNeedsShipping,
} from "@/lib/store/order-fulfilment";
import OrderReceipt from "@/lib/email-templates/order-receipt";

// ---------------------------------------------------------------------------
// checkout.success render harness (mirrors t072-ga4-money-authority.test.tsx)
// ---------------------------------------------------------------------------
vi.mock("@/components/ads/AdSenseLoader", () => ({ getAdsConsent: () => "denied" }));
const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({
    ...opts,
    options: opts,
    useSearch: () => ({ order_id: "order-digital-1" }),
  }),
  Link: ({ children, to, ...props }: any) =>
    React.createElement("a", { href: to, ...props }, children),
  useNavigate: () => navigate,
}));
vi.mock("@tanstack/react-start", () => {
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
vi.mock("@/lib/payment-debug.functions", () => ({
  getOrderReceiptStatus: () => Promise.resolve({}),
}));
vi.mock("@/lib/store/library.functions", () => ({
  listGuestOrderDownloads: () => Promise.resolve({ items: [] }),
}));
vi.mock("@/lib/guest-checkout.functions", () => ({
  getOrderByToken: () => Promise.resolve({}),
  resendGuestSignInLink: () => Promise.resolve({}),
}));
vi.mock("@/lib/commerce-events.functions", () => ({ claimPurchaseEmission: {} }));
vi.mock("@/lib/commerce-events", () => ({ trackPurchase: vi.fn(async () => undefined) }));

let serverOrder: any;
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => {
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
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ tier: null, isResolved: true }),
}));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/components/ui/ilwir", () => ({
  CompletionScene: ({ children, subtitle }: any) =>
    React.createElement("div", null, React.createElement("p", null, subtitle), children),
  PremiumButton: ({ children, ...p }: any) => React.createElement("button", p, children),
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/store-pricing", () => ({
  computeMembershipUpsell: () => null,
  formatPriceCents: (c: number) => `MYR ${(c / 100).toFixed(2)}`,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true }),
}));

import { Route as SuccessRoute } from "@/routes/checkout.success";
const SuccessPage = (SuccessRoute as any).component as React.ComponentType;

/** The live PDF order's real shape: inventory projection + download delivery. */
const DOWNLOAD_ORDER = {
  id: "order-digital-1",
  status: "paid",
  payment_status: "paid",
  payment_mode: "live",
  currency: "MYR",
  total_cents: 1500,
  order_items: [
    { id: "i1", product_title: "Training Plan PDF", unit_price_cents: 1500, quantity: 1 },
  ],
  commerce_quote: {
    lines: [{ product_kind: "power_up", delivery_method: "download", quantity: 1 }],
  },
};

const BOOST_ORDER = {
  ...DOWNLOAD_ORDER,
  order_items: [{ id: "i2", product_title: "Power-Up", unit_price_cents: 900, quantity: 1 }],
  commerce_quote: {
    lines: [{ product_kind: "power_up", delivery_method: "account_unlock", quantity: 1 }],
  },
};

const PHYSICAL_ORDER = {
  ...DOWNLOAD_ORDER,
  commerce_quote: {
    lines: [{ product_kind: "physical", delivery_method: "shipping", quantity: 1 }],
  },
};

beforeEach(() => {
  navigate.mockClear();
  serverOrder = DOWNLOAD_ORDER;
  sessionStorage.clear();
});
afterEach(cleanup);

describe("order-fulfilment — delivery_method is the fulfilment authority", () => {
  it("reads delivery_method, not the inventory product_kind", () => {
    expect(lineDelivery({ product_kind: "power_up", delivery_method: "download" })).toBe("download");
    expect(lineDelivery({ product_kind: "power_up", delivery_method: "account_unlock" })).toBe(
      "account_unlock",
    );
    expect(lineDelivery({ product_kind: "physical", delivery_method: "shipping" })).toBe("shipping");
  });

  it("falls back to the kind default on a legacy line with no delivery_method", () => {
    expect(lineDelivery({ product_kind: "physical" })).toBe("shipping");
    expect(lineDelivery({ product_kind: "power_up" })).toBe("account_unlock");
    // An unrecognised string is not a delivery method; the legacy default wins.
    expect(lineDelivery({ product_kind: "physical", delivery_method: "teleport" })).toBe("shipping");
  });

  it("a download line is NOT a boost, and an account_unlock line IS (control)", () => {
    const download = [{ product_kind: "power_up", delivery_method: "download" }];
    const unlock = [{ product_kind: "power_up", delivery_method: "account_unlock" }];
    expect(orderHasBoostLine(download)).toBe(false);
    expect(orderHasDownloadLine(download)).toBe(true);
    expect(orderHasBoostLine(unlock)).toBe(true);
    expect(orderHasDownloadLine(unlock)).toBe(false);
    // Legacy power_up with no delivery_method is still a boost.
    expect(orderHasBoostLine([{ product_kind: "power_up" }])).toBe(true);
  });

  it("orderNeedsShipping is true only for a shipping line", () => {
    expect(orderNeedsShipping([{ product_kind: "physical", delivery_method: "shipping" }])).toBe(
      true,
    );
    expect(orderNeedsShipping([{ product_kind: "physical" }])).toBe(true);
    expect(orderNeedsShipping([{ product_kind: "power_up", delivery_method: "download" }])).toBe(
      false,
    );
    expect(
      orderNeedsShipping([
        { product_kind: "power_up", delivery_method: "download" },
        { product_kind: "physical", delivery_method: "shipping" },
      ]),
    ).toBe(true);
  });

  it("tolerates null / undefined / empty input", () => {
    for (const helper of [orderHasBoostLine, orderHasDownloadLine, orderNeedsShipping]) {
      expect(helper(null)).toBe(false);
      expect(helper(undefined)).toBe(false);
      expect(helper([])).toBe(false);
    }
    expect(lineDelivery(null)).toBe("account_unlock");
  });
});

describe("checkout.success — a PDF purchase never claims an XP boost", () => {
  it("renders no boost activation notice for a paid download order", async () => {
    render(React.createElement(SuccessPage));
    await waitFor(() => expect(screen.getByText(/view my orders/i)).toBeTruthy());
    expect(screen.queryByTestId("boost-activation")).toBeNull();
  });

  it("CONTROL: a paid account_unlock order still shows the boost notice", async () => {
    serverOrder = BOOST_ORDER;
    render(React.createElement(SuccessPage));
    await waitFor(() => expect(screen.getByTestId("boost-activation")).toBeTruthy());
  });

  it("offers Download now -> /library above View my orders for a download order", async () => {
    render(React.createElement(SuccessPage));
    const download = await screen.findByTestId("receipt-download-now");
    expect(download.textContent).toMatch(/download now/i);
    download.click();
    expect(navigate).toHaveBeenCalledWith({ to: "/library" });
    const orders = screen.getByText(/view my orders/i);
    expect(download.compareDocumentPosition(orders) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("CONTROL: a physical order offers no Download now action", async () => {
    serverOrder = PHYSICAL_ORDER;
    render(React.createElement(SuccessPage));
    await waitFor(() => expect(screen.getByText(/view my orders/i)).toBeTruthy());
    expect(screen.queryByTestId("receipt-download-now")).toBeNull();
  });

  it("a sandbox download order never says anything will be shipped", async () => {
    serverOrder = { ...DOWNLOAD_ORDER, payment_mode: "sandbox" };
    render(React.createElement(SuccessPage));
    const notice = await screen.findByTestId("sandbox-notice-body");
    expect(notice.textContent).toMatch(/no real payment was taken/i);
    expect(notice.textContent).not.toMatch(/ship/i);
  });

  it("CONTROL: a sandbox physical order still warns nothing will be shipped", async () => {
    serverOrder = { ...PHYSICAL_ORDER, payment_mode: "sandbox" };
    render(React.createElement(SuccessPage));
    const notice = await screen.findByTestId("sandbox-notice-body");
    expect(notice.textContent).toMatch(/nothing\s+will be shipped/i);
  });
});

describe("order-receipt email — shipping copy is gated on needsShipping", () => {
  const orderId = "11111111-1111-4111-8111-111111111111";

  it("a digital-only receipt promises no shipping and no tracking", () => {
    const r = render(
      React.createElement(OrderReceipt, {
        orderId,
        needsShipping: false,
        hasDigitalItems: true,
        shippingFormatted: "MYR 10.00",
      }),
    );
    const text = r.container.textContent ?? "";
    expect(text).not.toMatch(/ship it\s*soon/i);
    expect(text).not.toMatch(/tracking/i);
    expect(text).toMatch(/nothing to ship/i);
    // The money row for shipping is omitted too.
    expect(text).not.toMatch(/Shipping ·/);
    // The library block survives.
    expect(r.getByText(/open my library/i).getAttribute("href")).toContain("/library");
    r.unmount();
  });

  it("CONTROL: a physical receipt still promises shipping and tracking", () => {
    const r = render(
      React.createElement(OrderReceipt, {
        orderId,
        needsShipping: true,
        shippingFormatted: "MYR 10.00",
      }),
    );
    const text = r.container.textContent ?? "";
    expect(text).toMatch(/ship it\s*soon/i);
    expect(text).toMatch(/tracking/i);
    expect(text).toMatch(/Shipping ·/);
    r.unmount();
  });

  it("a mixed order keeps both the shipping promise and the library block", () => {
    const r = render(
      React.createElement(OrderReceipt, { orderId, needsShipping: true, hasDigitalItems: true }),
    );
    const text = r.container.textContent ?? "";
    expect(text).toMatch(/ship it\s*soon/i);
    expect(text).toMatch(/waiting in your library/i);
    r.unmount();
  });

  it("defaults to the shipping promise when needsShipping is not supplied (legacy callers)", () => {
    const r = render(React.createElement(OrderReceipt, { orderId }));
    expect(r.container.textContent ?? "").toMatch(/ship it\s*soon/i);
    r.unmount();
  });
});

describe("every order-receipt send site derives needsShipping from the quote", () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

  it("guest + member receipt sends pass needsShipping", () => {
    const src = read("src/lib/guest-account.server.ts");
    expect(src.match(/needsShipping:/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(src).toContain("orderNeedsShipping");
  });

  it("the admin resend passes needsShipping", () => {
    const src = read("src/lib/admin.functions.ts");
    expect(src).toContain("needsShipping");
    expect(src).toContain("orderNeedsShipping");
  });

  it("checkout.success no longer reads product_kind as a catalogue kind", () => {
    const src = read("src/routes/checkout.success.tsx");
    expect(src).not.toMatch(/line\.product_kind === "power_up"/);
    expect(src).toContain("orderHasBoostLine");
  });
});
