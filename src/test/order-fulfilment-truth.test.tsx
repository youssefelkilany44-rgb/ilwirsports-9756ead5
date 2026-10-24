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
import { LocaleStoreProvider } from "@/lib/i18n";
import React from "react";

import {
  lineDelivery,
  mayMentionShipping,
  orderHasBoostLine,
  orderHasDownloadLine,
  orderNeedsShipping,
} from "@/lib/store/order-fulfilment";
import { commerceLineRequiresShipping } from "@/lib/commerce-quote";
import OrderReceipt from "@/lib/email-templates/order-receipt";

// ---------------------------------------------------------------------------
// checkout.success render harness (mirrors t072-ga4-money-authority.test.tsx)
// ---------------------------------------------------------------------------
vi.mock("@/components/ads/AdSenseLoader", () => ({ getAdsConsent: () => "denied" }));
const navigate = vi.fn();
/** Mutable so one harness can drive both the signed-in and the guest branch. */
let searchParams: Record<string, string> = { order_id: "order-digital-1" };
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({
    ...opts,
    options: opts,
    useSearch: () => searchParams,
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
    const key = JSON.stringify(opts?.queryKey ?? []);
    // The signed-in receipt key and the guest token-read key both carry the order.
    const isReceipt = key.includes("receipt") || key.includes("guest-order");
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
  // `CompletionScene.subtitle` is typed `string`, so the subtitle cannot carry
  // its own test id. The harness provides the container; the string under
  // assertion is the real one the route computed.
  CompletionScene: ({ children, subtitle }: any) =>
    React.createElement(
      "div",
      null,
      React.createElement("p", { "data-testid": "scene-subtitle" }, subtitle),
      children,
    ),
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

import { Route as SuccessRoute, paidFulfilmentClause } from "@/routes/checkout.success";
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
  searchParams = { order_id: "order-digital-1" };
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

describe("MINOR 4 — one shipping authority, not two", () => {
  /**
   * `commerceLineRequiresShipping` (commerce-quote.ts:43) is what the MONEY
   * quote uses to decide whether to charge shipping at all
   * (commerce-quote.ts:239). If the receipt disagreed with it, the quote would
   * charge nothing while the receipt promised a parcel. These cases are the
   * disagreement: an unrecognised / `indeterminate` delivery atom makes
   * `resolveCapabilities` refuse, so the quote charges no shipping.
   */
  const cases: Array<{ product_kind: "physical" | "power_up"; delivery_method?: string | null }> = [
    { product_kind: "physical", delivery_method: "shipping" },
    { product_kind: "physical", delivery_method: null },
    { product_kind: "physical", delivery_method: "indeterminate" },
    { product_kind: "physical", delivery_method: "teleport" },
    { product_kind: "power_up", delivery_method: "download" },
    { product_kind: "power_up", delivery_method: "account_unlock" },
    { product_kind: "power_up", delivery_method: null },
    { product_kind: "power_up", delivery_method: "none" },
    { product_kind: "physical", delivery_method: "download" },
  ];

  it.each(cases)("agrees with the money quote for %j", (line) => {
    expect(orderNeedsShipping([line])).toBe(commerceLineRequiresShipping(line as never));
  });

  it("an indeterminate atom is reported as indeterminate, never as shipping", () => {
    expect(lineDelivery({ product_kind: "physical", delivery_method: "indeterminate" })).toBe(
      "indeterminate",
    );
    expect(lineDelivery({ product_kind: "physical", delivery_method: "teleport" })).toBe(
      "indeterminate",
    );
    // CONTROL: a recognised atom and an absent atom are untouched.
    expect(lineDelivery({ product_kind: "physical", delivery_method: "shipping" })).toBe("shipping");
    expect(lineDelivery({ product_kind: "physical" })).toBe("shipping");
  });

  it("mayMentionShipping allows shipping copy only when the order ships or is pre-quote", () => {
    // A pre-quote order (no lines at all) keeps the parcel copy it had before
    // Phase E — that is the legacy default, not a guess about a download.
    expect(mayMentionShipping(null)).toBe(true);
    expect(mayMentionShipping(undefined)).toBe(true);
    expect(mayMentionShipping([])).toBe(true);
    expect(mayMentionShipping([{ product_kind: "physical", delivery_method: "shipping" }])).toBe(true);
    // CONTROLS: anything with a known non-shipping fulfilment must not.
    expect(mayMentionShipping([{ product_kind: "power_up", delivery_method: "download" }])).toBe(false);
    expect(mayMentionShipping([{ product_kind: "power_up", delivery_method: "account_unlock" }])).toBe(false);
    // Mixed ships.
    expect(
      mayMentionShipping([
        { product_kind: "power_up", delivery_method: "download" },
        { product_kind: "physical", delivery_method: "shipping" },
      ]),
    ).toBe(true);
  });
});

describe("MINOR 3 — the paid clause is three-way on the screen too", () => {
  it("names the real destination for each fulfilment, not always a parcel", () => {
    expect(paidFulfilmentClause([{ product_kind: "physical", delivery_method: "shipping" }], "library"))
      .toMatch(/on its way/i);
    expect(paidFulfilmentClause([{ product_kind: "power_up", delivery_method: "download" }], "library"))
      .toMatch(/library/i);
    // The account-unlock-only order is the gap: it is neither a parcel nor a file.
    const unlock = paidFulfilmentClause(
      [{ product_kind: "power_up", delivery_method: "account_unlock" }], "library",
    );
    expect(unlock).toMatch(/account/i);
    expect(unlock).not.toMatch(/on its way|ship|library/i);
    // A guest has no library yet; their files are listed on the receipt itself.
    expect(paidFulfilmentClause([{ product_kind: "power_up", delivery_method: "download" }], "receipt"))
      .toMatch(/listed on this receipt/i);
    // Pre-quote order keeps the parcel copy.
    expect(paidFulfilmentClause(null, "library")).toMatch(/on its way/i);
  });

  it("an account-unlock-only sandbox order is not told nothing will be shipped", async () => {
    serverOrder = {
      ...DOWNLOAD_ORDER,
      payment_mode: "sandbox",
      commerce_quote: {
        lines: [{ product_kind: "power_up", delivery_method: "account_unlock", quantity: 1 }],
      },
    };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const notice = await screen.findByTestId("sandbox-notice-body");
    expect(notice.textContent).toMatch(/no real payment was taken/i);
    expect(notice.textContent).not.toMatch(/ship/i);
  });

  it("an account-unlock-only paid order does not say the order is on its way", async () => {
    serverOrder = {
      ...DOWNLOAD_ORDER,
      commerce_quote: {
        lines: [{ product_kind: "power_up", delivery_method: "account_unlock", quantity: 1 }],
      },
    };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    await waitFor(() => expect(screen.getByText(/view my orders/i)).toBeTruthy());
    const text = screen.getByTestId("scene-subtitle").textContent ?? "";
    expect(text).not.toMatch(/on its way/i);
    expect(text).toMatch(/applied to your ILWIR account/i);
  });
});

describe("IMPORTANT 1 — the GUEST receipt never promises shipping for a download", () => {
  const asGuest = () => {
    searchParams = { order_id: "order-digital-1", token: "cf1f9d2e-0000-4000-8000-000000000000" };
  };

  it("drops the 'shipping to' fragment and the parcel clause for a paid download order", async () => {
    asGuest();
    serverOrder = { ...DOWNLOAD_ORDER, shipping_city: "Kuala Lumpur", has_payment_attempt: true };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const subtitle = await screen.findByTestId("scene-subtitle");
    const text = subtitle.textContent ?? "";
    expect(text).not.toMatch(/shipping to/i);
    expect(text).not.toMatch(/on its way/i);
    expect(text).toMatch(/download is ready/i);
    expect(text).toMatch(/Payment confirmed/i);
    expect(text).not.toMatch(/tracking/i);
  });

  it("CONTROL: a paid physical guest order still says shipping to the city and on its way", async () => {
    asGuest();
    serverOrder = { ...PHYSICAL_ORDER, shipping_city: "Kuala Lumpur", has_payment_attempt: true };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const subtitle = await screen.findByTestId("scene-subtitle");
    const text = subtitle.textContent ?? "";
    expect(text).toMatch(/shipping to Kuala Lumpur/i);
    expect(text).toMatch(/on its way/i);
  });

  it("a guest download receipt points at the files on the page, not at a library", async () => {
    asGuest();
    serverOrder = { ...DOWNLOAD_ORDER, has_payment_attempt: true };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const subtitle = await screen.findByTestId("scene-subtitle");
    const text = subtitle.textContent ?? "";
    expect(text).toMatch(/listed on this receipt/i);
    // A guest cannot reach /library without signing in, so never send them there.
    expect(text).not.toMatch(/in your library/i);
  });

  it("CONTROL: an unpaid guest download order makes no fulfilment promise at all", async () => {
    asGuest();
    serverOrder = {
      ...DOWNLOAD_ORDER,
      status: "pending",
      payment_status: "pending",
      has_payment_attempt: false,
    };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const subtitle = await screen.findByTestId("scene-subtitle");
    const text = subtitle.textContent ?? "";
    expect(text).not.toMatch(/Payment confirmed/i);
    expect(text).not.toMatch(/shipping to/i);
    expect(text).not.toMatch(/on its way/i);
  });
});

describe("checkout.success — a PDF purchase never claims an XP boost", () => {
  it("renders no boost activation notice for a paid download order", async () => {
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    await waitFor(() => expect(screen.getByText(/view my orders/i)).toBeTruthy());
    expect(screen.queryByTestId("boost-activation")).toBeNull();
  });

  it("CONTROL: a paid account_unlock order still shows the boost notice", async () => {
    serverOrder = BOOST_ORDER;
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    await waitFor(() => expect(screen.getByTestId("boost-activation")).toBeTruthy());
  });

  it("offers Download now -> /library above View my orders for a download order", async () => {
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const download = await screen.findByTestId("receipt-download-now");
    expect(download.textContent).toMatch(/download now/i);
    download.click();
    expect(navigate).toHaveBeenCalledWith({ to: "/library" });
    const orders = screen.getByText(/view my orders/i);
    expect(download.compareDocumentPosition(orders) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("CONTROL: a physical order offers no Download now action", async () => {
    serverOrder = PHYSICAL_ORDER;
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    await waitFor(() => expect(screen.getByText(/view my orders/i)).toBeTruthy());
    expect(screen.queryByTestId("receipt-download-now")).toBeNull();
  });

  it("a sandbox download order never says anything will be shipped", async () => {
    serverOrder = { ...DOWNLOAD_ORDER, payment_mode: "sandbox" };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
    const notice = await screen.findByTestId("sandbox-notice-body");
    expect(notice.textContent).toMatch(/no real payment was taken/i);
    expect(notice.textContent).not.toMatch(/ship/i);
  });

  it("CONTROL: a sandbox physical order still warns nothing will be shipped", async () => {
    serverOrder = { ...PHYSICAL_ORDER, payment_mode: "sandbox" };
    render(React.createElement(LocaleStoreProvider, { initial: "en" }, React.createElement(SuccessPage)));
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
