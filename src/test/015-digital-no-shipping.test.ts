/**
 * Spec 015 T024 (FR-C05) — digital-only carts never ask for or charge
 * shipping, and the address block is hidden.
 *
 * Shipping follows the resolved DELIVERY capability (`resolveCapabilities` /
 * `deliversDownload`), not the legacy `product_kind === "physical"` test.
 * Negative controls: a mixed physical+digital cart still ships ONCE, and the
 * physical jersey is unchanged.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { calculateCommerceQuote, commerceLineRequiresShipping, type CommerceQuoteInput } from "@/lib/commerce-quote";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";

// ---------------------------------------------------------------------------
// Capability resolver — shipping is a delivery decision, not a kind decision.
// ---------------------------------------------------------------------------
it("needs shipping only when the resolved delivery is shipping", () => {
  expect(commerceLineRequiresShipping({ product_kind: "physical" })).toBe(true);
  expect(commerceLineRequiresShipping({ product_kind: "power_up" })).toBe(false);
  expect(commerceLineRequiresShipping({ product_kind: "power_up", delivery_method: "download" })).toBe(false);
  // A declared override wins over the kind default.
  expect(commerceLineRequiresShipping({ product_kind: "physical", delivery_method: "none" })).toBe(false);
});

const line = (extra: Partial<CommerceQuoteInput["lines"][number]>) => ({
  variant_id: "jersey-m", product_id: "jersey", product_kind: "physical" as const,
  quantity: 1, unit_price_cents: 7900, currency: "MYR", preorder: false, ...extra,
});

it("prices a digital-only basket with no shipping line and total = subtotal", () => {
  const input: CommerceQuoteInput = {
    lines: [line({ variant_id: "guide", product_id: "guide", product_kind: "power_up",
      delivery_method: "download", unit_price_cents: 1500 })],
    membership: { tier: "free", welcome_eligible: false },
    product_rules: [],
    // A rate is present but must be ignored: nothing here ships.
    shipping: { region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" },
    tax_cents: 0,
  };
  const quote = calculateCommerceQuote(input);
  expect(quote.shipping_cents).toBe(0);
  expect(quote.shipping_region).toBeNull();
  expect(quote.grand_total_cents).toBe(1500);
});

it("charges shipping ONCE for a mixed physical + digital cart", () => {
  const input: CommerceQuoteInput = {
    lines: [
      line({}),
      line({ variant_id: "guide", product_id: "guide", product_kind: "power_up",
        delivery_method: "download", unit_price_cents: 1500 }),
    ],
    membership: { tier: "free", welcome_eligible: false },
    product_rules: [],
    shipping: { region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" },
    tax_cents: 0,
  };
  const quote = calculateCommerceQuote(input);
  expect(quote.shipping_cents).toBe(1000);
  expect(quote.shipping_region).toBe("MY");
  expect(quote.shipping_qualifying_subtotal_cents).toBe(7900);
  expect(quote.grand_total_cents).toBe(7900 + 1500 + 1000);
});

it("leaves a physical jersey unchanged (still ships)", () => {
  const input: CommerceQuoteInput = {
    lines: [line({ quantity: 2 })],
    membership: { tier: "free", welcome_eligible: false },
    product_rules: [],
    shipping: { region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" },
    tax_cents: 0,
  };
  const quote = calculateCommerceQuote(input);
  expect(quote.shipping_cents).toBe(1000);
  expect(quote.shipping_region).toBe("MY");
  expect(quote.grand_total_cents).toBe(2 * 7900 + 1000);
});

// ---------------------------------------------------------------------------
// Server resolver — a `digital_download` catalogue kind never triggers a
// shipping read or a shipping line.
// ---------------------------------------------------------------------------
const membership = vi.hoisted(() => vi.fn());
const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
vi.mock("@/lib/notify-admins.server", () => ({ notifyAdmins }));
beforeEach(() => {
  membership.mockResolvedValue({ ok: true, tier: "pro" });
  notifyAdmins.mockClear();
});

function product(kind: string, extra: Record<string, any> = {}) {
  return {
    id: `p-${kind}`, slug: `slug-${kind}`, currency: "MYR", product_kind: kind, preorder: false,
    is_active: true, status: "published", catalog_visible: true, ...extra,
  };
}

function client(variants: any[]) {
  const results: Record<string, any> = {
    product_variants: { data: variants, error: null },
    commerce_welcome_blocking_orders_v1: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: { data: { region: "MY", rate_cents: 1000, free_above_cents: null, currency: "MYR" }, error: null },
  };
  const from = vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected table ${table}`);
    const query: any = { then: (resolve: any) => Promise.resolve(results[table]).then(resolve) };
    for (const method of ["select", "in", "eq", "order", "limit", "maybeSingle"]) query[method] = () => query;
    return query;
  });
  return { from, rpc: vi.fn() };
}

it("resolves a digital_download-only cart with no shipping read and total = subtotal", async () => {
  const db = client([{ id: "v1", price_cents: 1500, stock: 0, reserved: 0,
    products: product("digital_download", { price_cents: 1500 }) }]);
  const quote = await resolveCommerceQuote(db, { items: [{ variant_id: "v1", quantity: 1 }] }, null);
  expect(quote.shipping_region).toBeNull();
  expect(quote.shipping_cents).toBe(0);
  expect(quote.grand_total_cents).toBe(1500);
  expect(db.from).not.toHaveBeenCalledWith("shipping_rates");
});

it("still ships ONCE for a mixed physical + digital_download cart", async () => {
  const db = client([
    { id: "v1", price_cents: 7900, stock: 5, reserved: 0, products: product("physical") },
    { id: "v2", price_cents: 1500, stock: 0, reserved: 0,
      products: product("digital_download", { id: "p-digital", slug: "guide", price_cents: 1500 }) },
  ]);
  const quote = await resolveCommerceQuote(db, { items: [
    { variant_id: "v1", quantity: 1 }, { variant_id: "v2", quantity: 1 },
  ] }, null);
  expect(quote.shipping_region).toBe("MY");
  expect(quote.shipping_cents).toBe(1000);
  expect(quote.grand_total_cents).toBe(7900 + 1500 + 1000);
});

// ---------------------------------------------------------------------------
// Checkout UI — the address block is hidden when nothing ships.
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({ cart: null as any, quote: null as any, navigate: vi.fn() }));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
    useQuery: (options: any) => {
      const k = options?.queryKey?.[0];
      if (k === "cart") return mocks.cart;
      if (k === "commerce-quote") return mocks.quote;
      return { data: null, isLoading: false, isError: false };
    },
    useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  };
});
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/checkout", state: {} }),
  useRouter: () => ({ history: { back: vi.fn() } }),
  useCanGoBack: () => false,
}));
const actorState={user:{id:"11111111-1111-4111-8111-111111111111",email:"a@b.test"},authConfirmed:true,actorRevision:7,session:{user:{id:"11111111-1111-4111-8111-111111111111"},access_token:"fixture-only"}};
vi.mock("@/lib/auth",()=>({useAuth:()=>actorState}));
vi.mock("@/lib/auth-boot",()=>({authBoot:{getState:()=>actorState}}));
vi.mock("@/hooks/use-customer-commerce-realtime",()=>({useCustomerCommerceRealtime:()=>undefined}));
vi.mock("@/lib/guest-checkout.functions",()=>({recoverGuestCheckoutCreation:vi.fn(),getGuestCheckoutRecoveryJourney:vi.fn()}));
vi.mock("@/lib/store-offers.functions",()=>({getStoreOffersPublic:vi.fn(async()=>[])}));
vi.mock("@/lib/payment-methods.functions",()=>({getOrderCheckoutRails:vi.fn(),getResolvedCheckoutRails:vi.fn()}));
vi.mock("@/lib/use-realtime-payment-methods",()=>({useRealtimePaymentMethods:()=>({hitpayEnabled:true,hitpayReady:true,whatsappEnabled:false,whatsappReady:false,duitnowEnabled:false,duitnowReady:false,isOnline:true,isLive:true,refetch:vi.fn()}),railAllowed:()=>true}));
vi.mock("@/lib/duitnow-ocr.functions",()=>({analyzeDuitNowReceipt:vi.fn()}));
vi.mock("@/components/navigation/BackButton",()=>({BackButton:()=>null}));
vi.mock("@/components/store/CommerceQuoteSummary",()=>({CommerceQuoteSummary:()=>null}));
vi.mock("@/hooks/useCommerceQuote",()=>({useCommerceQuote:()=>mocks.quote,parseQuoteLineIssues:()=>[]}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/store-payment-settings", () => ({ usePaymentSettings: () => ({ duitnowEnabled: false }) }));
vi.mock("@/lib/commerce-events", () => ({ trackBeginCheckout: vi.fn(), trackAddShippingInfo: vi.fn(), trackAddPaymentInfo: vi.fn() }));
vi.mock("@/lib/external-open", () => ({ openWhatsAppShare: vi.fn(), openWhatsAppChat: vi.fn() }));
vi.mock("@/components/payments/HitPayEmbed", () => ({ HitPayEmbed: () => null }));
vi.mock("@/lib/cart.functions", () => ({ getCart: vi.fn() }));
vi.mock("@/lib/store-preview.functions", () => ({
  getPreviewCart: vi.fn(), createPreviewCheckout: vi.fn(), simulatePreviewPayment: vi.fn(),
  getPreviewCommerceQuote: vi.fn(),
}));
vi.mock("@/lib/flex-order-state.functions", () => ({ markFlexOrderState: vi.fn() }));
vi.mock("@/lib/orders.functions", () => ({
  createOrderFromCart: vi.fn(), recoverMemberCheckoutCreation:vi.fn(),getMemberCheckoutRecoveryJourney:vi.fn(), replayMemberCheckoutCreation:vi.fn(), submitWhatsAppOrderClaim:vi.fn(), startHitpayCheckout: vi.fn(), submitStoreDuitNowProof: vi.fn(),
  getReceiptUploadUrl: vi.fn(), getDuitnowQrPublicUrl: vi.fn(), validateRewardCode: vi.fn(),
  STORE_CURRENCY: "MYR",
}));

import { Checkout } from "@/components/store/Checkout";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function cartRow(kind: string) {
  return { id: "ci-1", quantity: 1, variant_id: "v1", customer_input_snapshot: null,
    product_variants: { id: "v1", size: "L", color: null, price_cents: 7900, stock: 5,
      products: { id: "p1", slug: "s", title: "Item", price_cents: 7900, currency: "MYR",
        product_kind: kind, product_images: [] } } };
}

function cartQuery(allDigital: boolean) {
  return { data: { items: [cartRow(allDigital ? "digital_download" : "physical")], subtotal: 7900, shipping: allDigital ? 0 : 1000,
    currency: "MYR", all_digital: allDigital, shipping_rates: [], free_above_cents: null,
    bundle_discount: 0, signup_discount: 0, signup_pct: 0 },
    isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false };
}

function quoteQuery(overrides: Record<string, any>) {
  return { data: { quote_hash: "a".repeat(64), lines:[{variant_id:"v1",product_id:"p1",quantity:1,unit_price_cents:7900}],membership_snapshot:{tier:"free"}, currency: "MYR", grand_total_cents: 7900, shipping_region: "MY",
    base_subtotal_cents: 7900, product_discounts: [], order_discounts: [], payable_shipping_cents: 0,
    tax_cents: 0, ...overrides },
    isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false };
}

it("hides the address block when nothing ships", () => {
  mocks.cart = cartQuery(true);
  mocks.quote = quoteQuery({ shipping_region: null, grand_total_cents: 7900 });
  render(React.createElement(Checkout, { source: "live", mode: "real" }));
  expect(screen.queryByLabelText("checkout.address")).toBeNull();
  expect(screen.getByLabelText("checkout.fullName")).toBeTruthy();
});

it("shows the address block when the cart ships (jersey unchanged)", () => {
  mocks.cart = cartQuery(false);
  mocks.quote = quoteQuery({});
  render(React.createElement(Checkout, { source: "live", mode: "real" }));
  expect(screen.getByLabelText("checkout.address")).toBeTruthy();
});

it("a zero-total cart shows the free-claim copy and never reaches the payment step", () => {
  mocks.cart = cartQuery(true);
  mocks.quote = { data: undefined, isLoading: false, isError: true, isFetching: false, refetch: vi.fn(),
    error: new Error("QUOTE_ZERO_TOTAL_USE_FREE_CLAIM") };
  render(React.createElement(Checkout, { source: "live", mode: "real" }));
  expect(screen.getByTestId("checkout-quote-refusal-QUOTE_ZERO_TOTAL_USE_FREE_CLAIM")).toBeTruthy();
  expect(screen.getByText("commerce.quote.zeroTotal")).toBeTruthy();
  expect((screen.getByText("checkout.continue").closest("button") as HTMLButtonElement).disabled).toBe(true);
  // The pay step (and therefore startQuotedStorePayment) is never rendered.
  expect(screen.queryByText("checkout.paySecurely")).toBeNull();
});
