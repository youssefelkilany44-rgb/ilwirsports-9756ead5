import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  storefrontProduct: null as any,
  quoteError: null as string | null,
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
  getCommerceQuote: vi.fn(async () => { if (mocks.quoteError) throw new Error(mocks.quoteError); return null; }),
  getGuestCommerceQuote: vi.fn(async () => { if (mocks.quoteError) throw new Error(mocks.quoteError); return null; }),
}));
vi.mock("@/lib/use-realtime-payment-methods", () => ({
  useRealtimePaymentMethods: () => ({ isLive: true }),
}));
vi.mock("@/lib/payment-methods.functions", () => ({
  getResolvedCheckoutRails: vi.fn(async () => ({ rails: [] })),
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
vi.mock("@/components/store/ProductGallery", () => ({ ProductGallery: () => null }));
vi.mock("@/components/store/TrustRow", () => ({ TrustRow: () => null }));
vi.mock("@/components/support/SupportChat", () => ({ SupportChat: () => null }));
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
import { FREE_CLAIM_COPY, freeClaimErrorMessage } from "@/lib/store/free-claim.functions";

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


beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.claimFreeProduct.mockReset();
  mocks.addToCart.mockReset();
  mocks.quoteError = null;
  mocks.user = { id: "user-1" };
});
afterEach(() => cleanup());

describe("028 member-exclusive PDP", () => {
  it("keeps safe membership copy through both server and client error mapping", () => {
    const serverMessage = freeClaimErrorMessage({ message: "FREE_CLAIM_MEMBERSHIP_REQUIRED" });
    expect(serverMessage).toBe(FREE_CLAIM_COPY.FREE_CLAIM_MEMBERSHIP_REQUIRED);
    expect(freeClaimErrorMessage(new Error(serverMessage))).toBe(serverMessage);
  });

  it.each([
    ["guest free", null, "free", 0],
    ["signed-in free", { id: "user-1" }, "free", 0],
    ["guest paid", null, "one_time", 10000],
  ] as const)("shows the server-locked membership CTA for %s", async (_label, user, billing, price) => {
    mocks.user = user;
    mocks.quoteError = "QUOTE_MEMBERSHIP_REQUIRED";
    renderPDP(fixture({ product_kind: "digital_download", billing_model: billing, price_cents: price }));
    await waitFor(() => expect(screen.getAllByTestId("pdp-primary-cta")[0]).toHaveTextContent("Join to unlock"));
    for (const button of screen.getAllByTestId("pdp-primary-cta")) {
      expect(button).toHaveTextContent("Join to unlock");
      fireEvent.click(button);
    }
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/memberships" });
    expect(mocks.claimFreeProduct).not.toHaveBeenCalled();
    expect(mocks.addToCart).not.toHaveBeenCalled();
  });

  it("does not claim an upgrade is needed for an unavailable restriction read", async () => {
    mocks.quoteError = "QUOTE_PRODUCT_RESTRICTION_UNAVAILABLE";
    renderPDP(fixture({ product_kind: "digital_download", billing_model: "free" }));
    await waitFor(() => expect(screen.getAllByTestId("pdp-primary-cta")[0]).not.toHaveTextContent("Join to unlock"));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
