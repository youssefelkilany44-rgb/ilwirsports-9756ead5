/**
 * Phase E Task 3 — the post-claim screen.
 *
 * Task 1 made the receipt page tell the truth about fulfilment, but it reads
 * that truth from `orders.commerce_quote.lines`. A FREE claim writes no quote
 * at all: live order `a099bd6d` (QA Free Dua Card, a PDF) has
 * `commerce_quote = null` and `status = 'paid'`. So for the one order type
 * Task 3 owns, every Phase E predicate fell back to its legacy default and the
 * screen said "Your order is on its way." about a PDF — and showed no
 * "Download now" button at all, because `orderHasDownloadLine(null)` is false.
 *
 * `orderFulfilmentLinesById` closes that: when there is no quote, the fulfilment
 * truth is derived from the CATALOGUE kind of each item's product, reached
 * through the variant (`order_items` has no `product_id` — see
 * `guest-account.server.ts:orderHasDigitalItems`), and resolved through the
 * same `resolveCapabilities` the money quote uses. It is the shipping fallback
 * `orderNeedsShippingById` already relied on, returned as lines so EVERY
 * Phase E predicate can use it instead of only the shipping one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";

import { orderHasDownloadLine, orderNeedsShipping } from "@/lib/store/order-fulfilment";

// ---------------------------------------------------------------------------
// Server derivation
// ---------------------------------------------------------------------------
const db = vi.hoisted(() => ({
  quote: null as unknown,
  items: [] as unknown[],
  itemsError: null as unknown,
  capabilityColumnsRejected: false,
  lastItemColumns: "",
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let columns = "";
      const result = () => {
        if (table === "orders") return { data: { commerce_quote: db.quote }, error: null };
        if (table === "order_items") {
          db.lastItemColumns = columns;
          if (db.capabilityColumnsRejected && columns.includes("delivery_method")) {
            return { data: null, error: { code: "42703", message: "column does not exist" } };
          }
          return { data: db.items, error: db.itemsError };
        }
        return { data: null, error: null };
      };
      const builder: any = {
        select: (c: string) => {
          columns = c ?? "";
          return builder;
        },
        eq: () => builder,
        maybeSingle: async () => result(),
        then: (resolve: any) => Promise.resolve(result()).then(resolve),
      };
      return builder;
    },
  },
}));

import { orderFulfilmentLinesById } from "@/lib/store/order-fulfilment.server";

const item = (kind: string, delivery: string | null = null, variantId = "v1") => ({
  variant_id: variantId,
  variant: { products: { product_kind: kind, delivery_method: delivery } },
});

beforeEach(() => {
  db.quote = null;
  db.items = [];
  db.itemsError = null;
  db.capabilityColumnsRejected = false;
  db.lastItemColumns = "";
});
afterEach(cleanup);

describe("orderFulfilmentLinesById — fulfilment truth for an order with no quote", () => {
  it("derives a DOWNLOAD line for a free PDF claim (the live a099bd6d shape)", async () => {
    db.items = [item("digital_download")];
    const lines = await orderFulfilmentLinesById("a099bd6d");
    expect(orderHasDownloadLine(lines)).toBe(true);
    expect(orderNeedsShipping(lines)).toBe(false);
  });

  it("derives a SHIPPING line for a free physical freebie (negative control)", async () => {
    db.items = [item("physical")];
    const lines = await orderFulfilmentLinesById("order-physical");
    expect(orderNeedsShipping(lines)).toBe(true);
    expect(orderHasDownloadLine(lines)).toBe(false);
  });

  it("prefers the persisted quote whenever the order has one", async () => {
    db.quote = { lines: [{ product_kind: "power_up", delivery_method: "download" }] };
    // A contradictory catalogue read must be ignored — the quote is the snapshot
    // the customer was charged against, even when the product changed since.
    db.items = [item("physical")];
    const lines = await orderFulfilmentLinesById("order-quoted");
    expect(orderHasDownloadLine(lines)).toBe(true);
    expect(orderNeedsShipping(lines)).toBe(false);
  });

  it("honours a product's DECLARED delivery override over its kind default", async () => {
    db.items = [item("physical", "download")];
    const lines = await orderFulfilmentLinesById("order-override");
    expect(orderHasDownloadLine(lines)).toBe(true);
    expect(orderNeedsShipping(lines)).toBe(false);
  });

  it("returns null when nothing is readable, so callers keep the legacy default", async () => {
    db.itemsError = { message: "boom" };
    expect(await orderFulfilmentLinesById("order-broken")).toBeNull();
    db.itemsError = null;
    db.items = [];
    expect(await orderFulfilmentLinesById("order-empty")).toBeNull();
  });

  it("degrades to the kind-only read if the capability columns are not there yet", async () => {
    // This repo has twice blanked a surface by naming a column Postgres did not
    // have. `delivery_method` on `products` exists in the generated types, but
    // the retry means a deploy that lands ahead of a migration still answers.
    db.capabilityColumnsRejected = true;
    db.items = [{ variant_id: "v1", variant: { products: { product_kind: "digital_download" } } }];
    const lines = await orderFulfilmentLinesById("order-predeploy");
    expect(orderHasDownloadLine(lines)).toBe(true);
    expect(db.lastItemColumns).not.toContain("delivery_method");
  });
});

// ---------------------------------------------------------------------------
// The receipt screen (harness mirrors order-fulfilment-truth.test.tsx)
// ---------------------------------------------------------------------------
vi.mock("@/components/ads/AdSenseLoader", () => ({ getAdsConsent: () => "denied" }));
const navigate = vi.fn();
let searchParams: Record<string, string> = { order_id: "order-free-1" };
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ ...opts, options: opts, useSearch: () => searchParams }),
  Link: ({ children, to, params, ...props }: any) =>
    React.createElement(
      "a",
      { href: typeof to === "string" ? to.replace("$slug", params?.slug ?? "") : "#", ...props },
      children,
    ),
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
vi.mock("@/lib/payment-debug.functions", () => ({ getOrderReceiptStatus: () => Promise.resolve({}) }));
vi.mock("@/lib/store/library.functions", () => ({
  listGuestOrderDownloads: () => Promise.resolve({ items: [] }),
}));
vi.mock("@/lib/guest-checkout.functions", () => ({
  getOrderByToken: () => Promise.resolve({}),
  resendGuestSignInLink: () => Promise.resolve({}),
}));
vi.mock("@/lib/store.functions", () => ({ listProducts: () => Promise.resolve([]) }));
vi.mock("@/lib/commerce-events.functions", () => ({ claimPurchaseEmission: {} }));
vi.mock("@/lib/commerce-events", () => ({ trackPurchase: vi.fn(async () => undefined) }));

let serverOrder: any;
let suggestionRows: any[] = [];
/** Every `enabled` the rail's catalogue query was mounted with (M7). */
let railQueryEnabled: Array<boolean | undefined> = [];
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: any) => {
    const key = JSON.stringify(opts?.queryKey ?? []);
    if (key.includes("receipt") || key.includes("guest-order")) {
      return { data: serverOrder, isLoading: false, isError: false, error: null, refetch: vi.fn() };
    }
    if (key.includes("post-purchase") || key.includes("free-claim-paid-products")) {
      railQueryEnabled.push(opts?.enabled !== false);
      return {
        data: opts?.enabled === false ? undefined : suggestionRows,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      };
    }
    return { data: undefined, isLoading: false, isError: false, error: null, refetch: vi.fn() };
  },
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => ({ tier: null, isResolved: true }) }));
vi.mock("@/components/ReceiptStatusIndicator", () => ({ ReceiptStatusIndicator: () => null }));
vi.mock("@/components/store/CommerceQuoteSummary", () => ({ CommerceQuoteSummary: () => null }));
vi.mock("@/components/ui/ilwir", () => ({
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
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true, actorRevision: 0 }),
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: { getState: () => ({ user: { id: "u-1" }, authConfirmed: true, actorRevision: 0 }) },
}));

import { Route as SuccessRoute } from "@/routes/checkout.success";
const SuccessPage = (SuccessRoute as any).component as React.ComponentType;

/** The live free claim: paid, MYR 0, NO quote, download truth derived server-side. */
const FREE_DOWNLOAD_ORDER = {
  id: "order-free-1",
  status: "paid",
  payment_status: null,
  payment_mode: "free",
  currency: "MYR",
  total_cents: 0,
  commerce_quote: null,
  fulfilment_lines: [{ product_kind: "digital_download", delivery_method: null }],
  order_items: [
    { id: "i1", variant_id: "v-free", product_title: "QA Free Dua Card", quantity: 1, unit_price_cents: 0 },
  ],
};

const PHYSICAL_ORDER = {
  ...FREE_DOWNLOAD_ORDER,
  payment_status: "paid",
  payment_mode: "live",
  total_cents: 12900,
  fulfilment_lines: [{ product_kind: "physical", delivery_method: "shipping" }],
  order_items: [
    { id: "i2", variant_id: "v-kit", product_title: "ILWIR Home Kit", quantity: 1, unit_price_cents: 12900 },
  ],
};

const CATALOGUE = [
  {
    id: "p-kit",
    slug: "home-kit",
    title: "ILWIR Home Kit",
    price_cents: 12900,
    currency: "MYR",
    product_variants: [{ id: "v-kit", available: 6 }],
  },
  {
    id: "p-socks",
    slug: "match-socks",
    title: "Match Socks",
    price_cents: 3500,
    currency: "MYR",
    product_variants: [{ id: "v-socks", available: 12 }],
  },
  {
    id: "p-free",
    slug: "qa-free-dua-card",
    title: "QA Free Dua Card",
    price_cents: 0,
    currency: "MYR",
    product_variants: [{ id: "v-free", available: 99 }],
  },
];

beforeEach(() => {
  navigate.mockClear();
  serverOrder = FREE_DOWNLOAD_ORDER;
  suggestionRows = CATALOGUE;
  railQueryEnabled = [];
  searchParams = { order_id: "order-free-1" };
  sessionStorage.clear();
});

describe("the free claim's receipt screen", () => {
  it("offers the download instead of promising a parcel", () => {
    render(React.createElement(SuccessPage));
    const subtitle = screen.getByTestId("scene-subtitle").textContent ?? "";
    expect(subtitle).not.toMatch(/on its way|ship|tracking|Payment confirmed/i);
    expect(subtitle).toMatch(/No payment required/i);
    expect(subtitle).toMatch(/download is ready in your library/i);
    expect(screen.getByTestId("receipt-download-now")).toBeTruthy();
  });

  it("does not claim an XP boost is activating for a PDF", () => {
    render(React.createElement(SuccessPage));
    expect(screen.queryByTestId("boost-activation")).toBeNull();
  });

  it("sells something next: the rail excludes the claimed item and the free one", () => {
    render(React.createElement(SuccessPage));
    const rail = screen.getByTestId("post-purchase-suggestions");
    expect(rail.textContent).toMatch(/Explore paid products/i);
    // "QA Free Dua Card" is what they just claimed AND it is MYR 0 — both
    // reasons to leave it out.
    expect(rail.textContent).not.toMatch(/QA Free Dua Card/i);
    expect(screen.getByRole("link", { name: /Match Socks/i })).toBeTruthy();
  });

  it("a physical paid order keeps the parcel journey and gets no rail (negative control)", () => {
    serverOrder = PHYSICAL_ORDER;
    render(React.createElement(SuccessPage));
    expect(screen.getByTestId("scene-subtitle").textContent ?? "").toMatch(/on its way/i);
    expect(screen.queryByTestId("receipt-download-now")).toBeNull();
    expect(screen.queryByTestId("post-purchase-suggestions")).toBeNull();
  });

  it("renders no rail when the catalogue has nothing purchasable to offer", () => {
    suggestionRows = [CATALOGUE[2]];
    render(React.createElement(SuccessPage));
    expect(screen.queryByTestId("post-purchase-suggestions")).toBeNull();
  });
});

/**
 * The GUEST half. A guest free claim lands on ?order_id=…&token=… and is read
 * through `getOrderByToken`, a different view in the same file. Task 1 shipped
 * a member-only fix here once; these pin the guest view to the same truth.
 */
describe("the GUEST free claim's receipt screen", () => {
  const GUEST_TOKEN = "11111111-2222-4333-8444-555555555555";
  beforeEach(() => {
    searchParams = { order_id: "order-free-1", token: GUEST_TOKEN };
    serverOrder = { ...FREE_DOWNLOAD_ORDER, has_payment_attempt: false };
  });

  it("does not promise a parcel for a PDF with no quote", () => {
    render(React.createElement(SuccessPage));
    const subtitle = screen.getByTestId("scene-subtitle").textContent ?? "";
    expect(subtitle).not.toMatch(/on its way|shipping to|tracking|Payment confirmed/i);
    expect(subtitle).toMatch(/No payment required/i);
    expect(subtitle).toMatch(/download is ready/i);
  });

  it("offers the same rail, excluding the claimed MYR 0 item", () => {
    render(React.createElement(SuccessPage));
    const rail = screen.getByTestId("post-purchase-suggestions");
    expect(rail.textContent).toMatch(/Explore paid products/i);
    expect(rail.textContent).not.toMatch(/QA Free Dua Card/i);
    expect(screen.getByRole("link", { name: /Match Socks/i })).toBeTruthy();
  });

  it("a guest physical order keeps the parcel copy and gets no rail (negative control)", () => {
    serverOrder = { ...PHYSICAL_ORDER, has_payment_attempt: true };
    render(React.createElement(SuccessPage));
    expect(screen.getByTestId("scene-subtitle").textContent ?? "").toMatch(/on its way/i);
    expect(screen.queryByTestId("post-purchase-suggestions")).toBeNull();
  });
});

/**
 * Fix round 1 — M7: the rail is for a PAID download only. Removing `isPaid &&`
 * / `isGuestPaid &&` kept the suite green, so nothing guarded it. M8: the rail
 * mounts AFTER the catalogue read returns, so it must sit below every control
 * that painted first, or the support link jumps under the shopper's thumb.
 */
describe("fix round 1 — the rail waits for payment and never pushes controls down", () => {
  const GUEST_TOKEN = "11111111-2222-4333-8444-555555555555";
  const PENDING_DOWNLOAD = { ...FREE_DOWNLOAD_ORDER, status: "pending", payment_status: null };

  it("M7 member: a PENDING download order shows no rail and never enables the catalogue read", () => {
    serverOrder = PENDING_DOWNLOAD;
    render(React.createElement(SuccessPage));
    expect(screen.queryByTestId("post-purchase-suggestions")).toBeNull();
    expect(railQueryEnabled.length).toBeGreaterThan(0);
    expect(railQueryEnabled.every((e) => e === false)).toBe(true);
  });

  it("M7 guest: a PENDING download order shows no rail and never enables the catalogue read", () => {
    searchParams = { order_id: "order-free-1", token: GUEST_TOKEN };
    serverOrder = { ...PENDING_DOWNLOAD, has_payment_attempt: true };
    render(React.createElement(SuccessPage));
    expect(screen.queryByTestId("post-purchase-suggestions")).toBeNull();
    expect(railQueryEnabled.length).toBeGreaterThan(0);
    expect(railQueryEnabled.every((e) => e === false)).toBe(true);
  });

  it("M7 control: a PAID download order does enable it", () => {
    render(React.createElement(SuccessPage));
    expect(railQueryEnabled).toContain(true);
  });

  const follows = (later: Element, earlier: Element) =>
    (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  it("M8 member: the rail renders BELOW the support link", () => {
    render(React.createElement(SuccessPage));
    const rail = screen.getByTestId("post-purchase-suggestions");
    const support = screen.getByRole("button", { name: /Message support/i });
    expect(follows(rail, support)).toBe(true);
  });

  it("M8 guest: the rail renders BELOW the last action (Continue shopping)", () => {
    searchParams = { order_id: "order-free-1", token: GUEST_TOKEN };
    serverOrder = { ...FREE_DOWNLOAD_ORDER, has_payment_attempt: false };
    render(React.createElement(SuccessPage));
    const rail = screen.getByTestId("post-purchase-suggestions");
    const actions = screen.getAllByRole("button");
    expect(follows(rail, actions[actions.length - 1])).toBe(true);
  });

  it("M1: an owned item renamed after purchase is still excluded by its variant", () => {
    serverOrder = {
      ...FREE_DOWNLOAD_ORDER,
      order_items: [
        // The title frozen at purchase no longer matches the catalogue's.
        { id: "i9", variant_id: "v-socks", product_title: "Old Socks Name", quantity: 1, unit_price_cents: 3500 },
      ],
    };
    render(React.createElement(SuccessPage));
    expect(screen.queryByRole("link", { name: /Match Socks/i })).toBeNull();
    expect(screen.getByRole("link", { name: /ILWIR Home Kit/i })).toBeTruthy();
  });
});
