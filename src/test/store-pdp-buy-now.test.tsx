import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  storefrontProduct: null as any,
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
  addVariant: vi.fn(),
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

vi.mock("@/lib/store-reviews.functions", () => ({
  submitProductReview: vi.fn(),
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
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/lib/analytics", () => ({
  track: mocks.track,
}));

vi.mock("@/lib/commerce-events", () => ({
  trackViewItem: vi.fn(),
  trackViewItemList: vi.fn(),
  trackSelectItem: vi.fn(),
}));

vi.mock("@/lib/share-analytics", () => ({
  trackShareEvent: vi.fn(),
}));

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
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
    },
  },
}));

vi.mock("@/components/store/ProductSpinViewer", () => ({
  ProductSpinViewer: () => null,
}));

vi.mock("@/components/store/ProductVideo", () => ({
  ProductVideo: () => null,
}));

vi.mock("@/components/membership/MemberPrice", () => ({
  MemberPrice: () => null,
}));

vi.mock("@/components/membership/EarlyAccessGate", () => ({
  EarlyAccessGate: ({ children }: any) => React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({
  DiamondIcon: () => null,
}));

vi.mock("@/lib/store-badges", () => ({
  BADGE_CLASS: {},
  BADGE_LABEL: { best_seller: "Popular this month" },
  LOW_STOCK_THRESHOLD: 10,
  badgeLabel: (b: string) =>
    ({ best_seller: "Popular this month", low_stock: "Low Stock" }[b] ?? b),
  topBadge: () => null,
}));

vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({ limited: true }),
}));

vi.mock("@/components/store/useAddToCartFlow", () => ({
  useAddToCartFlow: () => ({
    addVariant: mocks.addVariant,
    isPending: false,
    error: null,
  }),
}));

import { ProductDetail } from "@/components/store/ProductDetail";

function createProductFixture({
  preorder = false,
  variants = [{ id: "var-1", size: "M", stock: 5 }],
  badges = [] as string[],
}: {
  preorder?: boolean;
  variants?: Array<Record<string, unknown>>;
  badges?: string[];
} = {}) {
  return {
    product: {
      id: "product-1",
      slug: "alpha-jersey",
      title: "Alpha Jersey",
      price_cents: 8900,
      currency: "MYR",
      preorder,
      product_images: [{ url: "/alpha.jpg", position: 0 }],
      product_variants: variants,
      badges,
      description: "Elite performance jersey.",
    },
    reviews: [],
    rating_avg: 5,
    rating_count: 1,
  };
}

function renderPDP(fixture: ReturnType<typeof createProductFixture>) {
  mocks.storefrontProduct = fixture;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProductDetail slug="alpha-jersey" source="live" mode="real" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.track.mockReset();
  mocks.addVariant.mockReset().mockResolvedValue({ status: "added", variantId: "var-1" });
  mocks.user = { id: "user-1" };
});

afterEach(() => cleanup());

describe("ProductDetail buy-now vs add-to-cart routing", () => {
  it("exposes the paid-order popularity signal for browser verification", () => {
    renderPDP(createProductFixture({ badges: ["best_seller"] }));

    expect(screen.getByTestId("pdp-popular-this-month").textContent).toContain(
      "Popular this month",
    );
  });

  it("exposes the selected variant's real low-stock value for browser verification", () => {
    renderPDP(createProductFixture({ variants: [{ id: "var-low", size: "M", stock: 4 }] }));

    const signal = screen.getByTestId("pdp-low-stock");
    expect(signal.getAttribute("data-variant-id")).toBe("var-low");
    expect(signal.getAttribute("data-stock")).toBe("4");
  });

  it("Buy now CTA routes to the /cart bag (review before checkout), not straight to checkout", async () => {
    renderPDP(createProductFixture({ preorder: true }));

    // Preorder shows "store.pdp.buyNow"
    const buyButtons = screen.getAllByText("store.pdp.buyNow");
    expect(buyButtons.length).toBeGreaterThan(0);

    // Click the first buy button (inline CTA)
    fireEvent.click(buyButtons[0]);

    await waitFor(() => expect(mocks.addVariant).toHaveBeenCalled());
    // Buy Now now lands in the bag so the buyer can edit/remove or add a promo
    // before paying — it must NOT jump straight to checkout.
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/cart" }));
    expect(mocks.navigate).not.toHaveBeenCalledWith({ to: "/checkout" });
  });

  it("non-preorder Add to cart CTA adds and stays on page without navigating", async () => {
    renderPDP(createProductFixture({ preorder: false }));

    // Non-preorder shows "store.pdp.addToCart"
    const addButtons = screen.getAllByText("store.pdp.addToCart");
    expect(addButtons.length).toBeGreaterThan(0);

    // Click the add button
    fireEvent.click(addButtons[0]);

    await waitFor(() => expect(mocks.addVariant).toHaveBeenCalled());
    // Should NOT navigate to /checkout
    expect(mocks.navigate).not.toHaveBeenCalledWith({ to: "/checkout" });
  });
});
