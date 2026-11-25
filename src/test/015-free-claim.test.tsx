/**
 * Spec 015 T031 (FR-D03/FR-D04) — the free-claim flow.
 *
 * Proves, through the REAL `useAddToCartFlow` (not a stub), that a free line:
 *   − calls the free-claim rail and never the cart,
 *   − never calls `startQuotedStorePayment` (the T031 negative control),
 *   − validates a guest email,
 *   − asks for an address on a free PHYSICAL line and not on a free DIGITAL one,
 *   − renders safe copy for every RPC code (never raw DB text).
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  storefrontProduct: null as any,
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
  claimFreeProduct: vi.fn(),
  addToCart: vi.fn(),
  addPreviewCartItem: vi.fn(),
  startQuotedStorePayment: vi.fn(),
  saveGuestPersonalizationDraft: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => (typeof fn === "function" ? fn : vi.fn().mockResolvedValue({})),
  createMiddleware: () => ({ server: () => ({}), validator: () => ({ server: () => ({}) }) }),
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      validator: () => chain,
      handler: () => vi.fn(),
    };
    return chain;
  },
}));

vi.mock("@/lib/store/free-claim.functions", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, claimFreeProduct: mocks.claimFreeProduct };
});
vi.mock("@/lib/cart.functions", () => ({ addToCart: mocks.addToCart }));
vi.mock("@/lib/store-preview.functions", () => ({
  addPreviewCartItem: mocks.addPreviewCartItem,
  getPreviewCommerceQuote: vi.fn(async () => null),
}));
vi.mock("@/lib/commerce-payment.server", () => ({
  startQuotedStorePayment: mocks.startQuotedStorePayment,
}));
vi.mock("@/lib/guest-personalization-draft", () => ({
  saveGuestPersonalizationDraft: mocks.saveGuestPersonalizationDraft,
}));

vi.mock("@/lib/store.functions", () => ({
  toggleWishlist: vi.fn(),
  saveGuestWishlist: vi.fn(),
  getFoundingPlayerCampaignStatus: vi.fn().mockResolvedValue({ active: false }),
}));
vi.mock("@/lib/store-extras.functions", () => ({
  getProductExtras: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/store-bundles.functions", () => ({
  getBundleForProduct: vi.fn().mockResolvedValue(null),
  addBundleToCart: vi.fn(),
}));
vi.mock("@/lib/store-offers.functions", () => ({
  getVolumeTiersForProduct: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/store-reviews.functions", () => ({ submitProductReview: vi.fn() }));
vi.mock("@/lib/commerce-quote.functions", () => ({
  getCommerceQuote: vi.fn(async () => null),
  getGuestCommerceQuote: vi.fn(async () => null),
}));
vi.mock("@/components/store/useStorefrontData", () => ({
  useStorefrontProduct: () => ({
    data: mocks.storefrontProduct,
    isLoading: false,
    isError: false,
    error: null,
  }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mocks.user, authConfirmed: true, actorRevision: 0 }),
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    ready: async () => {},
    getState: () => ({ user: mocks.user, authConfirmed: true, actorRevision: 0 }),
  },
}));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));
vi.mock("@/lib/commerce-events", () => ({ trackViewItem: vi.fn(), trackAddToCart: vi.fn() }));
vi.mock("@/lib/share-analytics", () => ({ trackShareEvent: vi.fn() }));
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}:${String(values.count ?? values.size ?? values.option ?? "")}` : key,
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) } },
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/store/ProductSpinViewer", () => ({ ProductSpinViewer: () => null }));
vi.mock("@/components/store/ProductVideo", () => ({ ProductVideo: () => null }));
vi.mock("@/components/membership/MemberPrice", () => ({ MemberPrice: () => null }));
vi.mock("@/components/membership/EarlyAccessGate", () => ({
  EarlyAccessGate: ({ children }: any) => React.createElement(React.Fragment, null, children),
}));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/store-badges", () => ({
  BADGE_CLASS: {},
  BADGE_LABEL: {},
  LOW_STOCK_THRESHOLD: 10,
  badgeLabel: (b: string) => b,
  topBadge: () => null,
}));
vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({ limited: true }),
}));

import { ProductDetail } from "@/components/store/ProductDetail";
import { freeClaimErrorMessage } from "@/lib/store/free-claim.functions";

function fixture(extra: Record<string, unknown>) {
  return {
    product: {
      id: "product-1",
      slug: "alpha-jersey",
      title: "Alpha Jersey",
      price_cents: 0,
      currency: "MYR",
      product_images: [{ url: "/alpha.jpg", position: 0 }],
      product_variants: [{ id: "var-1", size: null, stock: 5 }],
      description: "Free item.",
      ...extra,
    },
    reviews: [],
  };
}

function renderPDP(f: ReturnType<typeof fixture>) {
  mocks.storefrontProduct = f;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProductDetail slug="alpha-jersey" source="live" mode="real" />
    </QueryClientProvider>,
  );
}

function clickPrimaryCta() {
  const ctas = screen.getAllByTestId("pdp-primary-cta");
  fireEvent.click(ctas[0]);
}

const FREE_DIGITAL = {
  product_kind: "digital_download",
  billing_model: "free",
  product_variants: [{ id: "var-1", size: null, stock: 5 }],
};
const FREE_PHYSICAL = {
  product_kind: "physical",
  billing_model: "free",
  product_variants: [{ id: "var-1", size: "M", stock: 5 }],
};

beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.track.mockReset();
  mocks.claimFreeProduct.mockReset().mockResolvedValue({ order_id: "order-1" });
  mocks.addToCart.mockReset();
  mocks.addPreviewCartItem.mockReset();
  mocks.startQuotedStorePayment.mockReset();
  mocks.saveGuestPersonalizationDraft.mockReset();
  mocks.user = { id: "user-1" };
});
afterEach(() => cleanup());

describe("015 T031 free claim — the free path", () => {
  it("a signed-in free DIGITAL claim calls the free rail and never the cart/HitPay", async () => {
    renderPDP(fixture(FREE_DIGITAL));
    clickPrimaryCta();

    await waitFor(() => expect(mocks.claimFreeProduct).toHaveBeenCalledTimes(1));
    const arg = mocks.claimFreeProduct.mock.calls[0][0];
    expect(arg.data.product_id).toBe("product-1");
    expect(arg.data.variant_id).toBe("var-1");
    expect(arg.data.shipping).toBeUndefined();

    expect(mocks.addToCart).not.toHaveBeenCalled();
    expect(mocks.addPreviewCartItem).not.toHaveBeenCalled();
    // NEGATIVE CONTROL (T031): the payment rail is never started for a free claim.
    expect(mocks.startQuotedStorePayment).not.toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith(
      expect.objectContaining({ to: "/checkout/success" }),
    );
  });

  it("a guest email is required and validated before any claim", async () => {
    mocks.user = null;
    renderPDP(fixture(FREE_DIGITAL));
    clickPrimaryCta();

    // The panel opens; no claim has fired yet.
    expect(screen.getByTestId("free-claim-panel")).toBeTruthy();
    expect(mocks.claimFreeProduct).not.toHaveBeenCalled();

    // Empty / invalid email → inline safe copy, still no claim.
    fireEvent.click(screen.getByTestId("free-claim-submit"));
    expect(screen.getByTestId("free-claim-error").textContent).toBe(
      "store.pdp.freeClaimEmailInvalid",
    );
    expect(mocks.claimFreeProduct).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("free-claim-email"), {
      target: { value: "not-an-email" },
    });
    fireEvent.click(screen.getByTestId("free-claim-submit"));
    expect(mocks.claimFreeProduct).not.toHaveBeenCalled();

    // A valid email claims.
    fireEvent.change(screen.getByTestId("free-claim-email"), {
      target: { value: "guest@example.com" },
    });
    fireEvent.click(screen.getByTestId("free-claim-submit"));
    await waitFor(() => expect(mocks.claimFreeProduct).toHaveBeenCalledTimes(1));
    expect(mocks.claimFreeProduct.mock.calls[0][0].data.email).toBe("guest@example.com");
    expect(mocks.startQuotedStorePayment).not.toHaveBeenCalled();
  });

  it("a free PHYSICAL line asks for an address; a free DIGITAL line does not", () => {
    mocks.user = null;
    const { unmount } = renderPDP(fixture(FREE_PHYSICAL));
    clickPrimaryCta();
    expect(screen.getByTestId("free-claim-address")).toBeTruthy();
    expect(screen.getByTestId("free-claim-city")).toBeTruthy();
    unmount();
    cleanup();

    renderPDP(fixture(FREE_DIGITAL));
    clickPrimaryCta();
    expect(screen.getByTestId("free-claim-panel")).toBeTruthy();
    expect(screen.queryByTestId("free-claim-address")).toBeNull();
    expect(screen.queryByTestId("free-claim-city")).toBeNull();
  });

  it("a free PHYSICAL claim sends the address; a free DIGITAL claim sends none", async () => {
    renderPDP(fixture(FREE_PHYSICAL));
    clickPrimaryCta();
    fireEvent.change(screen.getByTestId("free-claim-name"), { target: { value: "Aina" } });
    fireEvent.change(screen.getByTestId("free-claim-address"), {
      target: { value: "12 Jalan Sukan" },
    });
    fireEvent.change(screen.getByTestId("free-claim-city"), { target: { value: "KL" } });
    fireEvent.change(screen.getByTestId("free-claim-postcode"), { target: { value: "50000" } });
    fireEvent.click(screen.getByTestId("free-claim-submit"));

    await waitFor(() => expect(mocks.claimFreeProduct).toHaveBeenCalledTimes(1));
    expect(mocks.claimFreeProduct.mock.calls[0][0].data.shipping).toMatchObject({
      name: "Aina",
      address: "12 Jalan Sukan",
      city: "KL",
      postcode: "50000",
    });
    expect(mocks.startQuotedStorePayment).not.toHaveBeenCalled();
  });
});

describe("015 T031 free claim — safe error copy", () => {
  const CODES = [
    "FREE_CLAIM_NOT_FREE",
    "FREE_CLAIM_LIMIT",
    "OUT_OF_STOCK",
    "PRODUCT_UNAVAILABLE",
    "FREE_CLAIM_EMAIL_REQUIRED",
  ];

  it("maps every RPC code to copy that never contains the raw code", () => {
    for (const code of CODES) {
      const copy = freeClaimErrorMessage(code);
      expect(copy).toBeTruthy();
      expect(copy).not.toContain(code);
      expect(copy).not.toMatch(/_/);
    }
    expect(freeClaimErrorMessage("some raw pg error")).toBe(
      freeClaimErrorMessage(new Error("unmapped")),
    );
  });

  it.each(CODES)("renders safe copy for %s and never starts payment", async (code) => {
    mocks.claimFreeProduct.mockRejectedValueOnce(new Error(code));
    renderPDP(fixture(FREE_DIGITAL));
    clickPrimaryCta();

    const alert = await screen.findByTestId("free-claim-error");
    expect(alert.textContent).toBe(freeClaimErrorMessage(code));
    expect(alert.textContent).not.toContain(code);
    expect(mocks.addToCart).not.toHaveBeenCalled();
    expect(mocks.startQuotedStorePayment).not.toHaveBeenCalled();
    cleanup();
  });
});
