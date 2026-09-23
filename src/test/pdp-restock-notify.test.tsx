import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  storefrontProduct: null as any,
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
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
  BADGE_LABEL: {},
  LOW_STOCK_THRESHOLD: 10,
  topBadge: () => null,
}));

vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({ limited: true }),
}));

vi.mock("@/components/store/useAddToCartFlow", () => ({
  useAddToCartFlow: () => ({
    addVariant: vi.fn(),
    isPending: false,
    error: null,
  }),
}));

import { ProductDetail } from "@/components/store/ProductDetail";

function createProductFixture({
  preorder = false,
  variants = [{ id: "var-1", size: "M", stock: 0 }],
}: {
  preorder?: boolean;
  variants?: Array<Record<string, unknown>>;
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
      description: "Elite performance jersey.",
    },
    reviews: [],
  };
}

function renderPdp(fixture: ReturnType<typeof createProductFixture>) {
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
  mocks.user = { id: "user-1" };
  mocks.storefrontProduct = null;
});

afterEach(() => {
  cleanup();
});

describe("PDP restock-interest notification parity", () => {
  it("renders the notify affordance for a non-preorder fully-OOS product", () => {
    renderPdp(
      createProductFixture({
        preorder: false,
        variants: [
          { id: "var-1", size: "M", stock: 0 },
          { id: "var-2", size: "L", stock: 0 },
        ],
      }),
    );

    expect(screen.getByText("store.notify")).toBeTruthy();
    expect(screen.getByRole("button", { name: "store.notify.aria" })).toBeTruthy();
  });

  it("does NOT render the notify affordance when any variant is in stock", () => {
    renderPdp(
      createProductFixture({
        preorder: false,
        variants: [
          { id: "var-1", size: "M", stock: 0 },
          { id: "var-2", size: "L", stock: 5 },
        ],
      }),
    );

    expect(screen.queryByText("store.notify")).toBeNull();
    expect(screen.queryByRole("button", { name: "store.notify.aria" })).toBeNull();
    expect(screen.getByText("store.wishlist.save")).toBeTruthy();
    expect(screen.getByRole("button", { name: "store.wishlist.saveAria" })).toBeTruthy();
  });

  it("does NOT render the notify affordance for a preorder product even when variants have 0 stock", () => {
    renderPdp(
      createProductFixture({
        preorder: true,
        variants: [
          { id: "var-1", size: "M", stock: 0 },
          { id: "var-2", size: "L", stock: 0 },
        ],
      }),
    );

    expect(screen.queryByText("store.notify")).toBeNull();
    expect(screen.queryByRole("button", { name: "store.notify.aria" })).toBeNull();
    expect(screen.getByText("store.wishlist.save")).toBeTruthy();
    expect(screen.getByRole("button", { name: "store.wishlist.saveAria" })).toBeTruthy();
  });

  it("exposes the store.notify.aria accessible label on the notify affordance", () => {
    renderPdp(
      createProductFixture({
        preorder: false,
        variants: [{ id: "var-1", size: "M", stock: 0 }],
      }),
    );

    const notifyButton = screen.getByRole("button", { name: "store.notify.aria" });
    expect(notifyButton).toBeTruthy();
    expect(notifyButton.getAttribute("aria-label")).toBe("store.notify.aria");
  });
});
