import { describe, expect, it, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  cartData: { data: null as any, isLoading: false, isError: false, error: null as Error | null, refetch: vi.fn(), isFetching: false },
  navigate: vi.fn(),
  user: { id: "user-test" } as { id: string } | null,
  membership: { tier: "pro" as string },
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: any) => {
      const k = options?.queryKey?.[0];
      if (k === "cart") return mocks.cartData;
      if (k === "rewards") return { data: { rewards: [{ unlocked: true, expired: false, percent: 15, code: "ILWIR15" }], level: 9 } };
      if (k === "store-offers") return { data: { gwp: { id: "g1", active: true, title: "Barakah", reward_type: "barakah", threshold_cents: 30000, currency: "MYR", gift_product_id: null, gift_variant_id: null, barakah_amount_cents: 5000, copy_progress: null, copy_unlocked: null }, tiers: [{ id: "t1", product_id: null, min_qty: 3, discount_pct: 10, active: true }] } };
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
  useRouter: () => ({ preloadRoute: async () => undefined }),
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/cart", state: {} }),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/hooks/use-membership", () => ({ useMembership: () => mocks.membership }));
vi.mock("@/hooks/use-once-action", () => ({ useOnceAction: (fn: any) => fn }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/SmartImage", () => ({ SmartImage: (p: any) => React.createElement("img", p) }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (key: string, v?: Record<string, unknown>) => (v ? `${key} ${JSON.stringify(v)}` : key) }),
}));

import { Cart } from "@/components/store/Cart";

// RAW getCart item shape (as written to ["cart"] by prefetch.ts) — exposes
// product_variants, NOT the normalized `product`. Reading it.product.id on this
// shape was the crash ("Cannot read properties of undefined (reading 'id')").
function rawItem(i: number) {
  return {
    id: `ci-${i}`,
    quantity: 1,
    variant_id: `var-${i}`,
    created_at: "2026-08-16T00:00:00Z",
    product_variants: {
      id: `var-${i}`,
      size: "XS",
      color: null,
      price_cents: 7900,
      stock: 5,
      product_packages: { code: "signal", title: "The Signal Jersey", included_items: [], campaign_eligible: true },
      products: {
        id: "prod-1",
        slug: "ilwir-home-kit",
        title: "ILWIR Home Kit",
        price_cents: 7900,
        currency: "MYR",
        product_kind: "physical",
        product_images: [{ url: "https://x/y.jpg", position: 0 }],
      },
    },
  };
}

afterEach(() => cleanup());

describe("Cart populated crash probe", () => {
  it("renders a 12-item live cart from RAW cache data without throwing (prefetch-poison regression)", () => {
    mocks.cartData = {
      // Raw getCart shape — exactly what prefetch.ts stores under ["cart"].
      data: {
        cartId: "cart-1",
        items: Array.from({ length: 12 }, (_, i) => rawItem(i)),
        subtotal: 94800,
        shipping: 0,
        total: 94800,
        free_above_cents: 25000,
        bundle_discount: 0,
        signup_discount: 0,
        signup_pct: 0,
        all_digital: false,
      },
      isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false,
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><Cart source="live" mode="real" /></QueryClientProvider>);
    // Renders the normalized cart, not the empty state, and does not throw.
    expect(screen.queryByTestId("cart-empty")).toBeNull();
    expect(screen.getAllByText("ILWIR Home Kit").length).toBeGreaterThan(0);
  });

  it("cart row image = lowest-position product image, not raw [0] (primary-image parity with feed/SEO/bundles/offers)", () => {
    // Admin reorders images → insertion order ≠ position order. Every other
    // store surface sorts by position; the cart must not be the outlier.
    const item = rawItem(0);
    (item.product_variants.products as any).product_images = [
      { url: "https://x/lifestyle-shot.jpg", position: 2 },
      { url: "https://x/primary.jpg", position: 0 },
      { url: "https://x/detail.jpg", position: 1 },
    ];
    mocks.cartData = {
      data: {
        cartId: "cart-1",
        items: [item],
        subtotal: 7900,
        shipping: 0,
        total: 7900,
        free_above_cents: 25000,
        bundle_discount: 0,
        signup_discount: 0,
        signup_pct: 0,
        all_digital: false,
      },
      isLoading: false, isError: false, error: null, refetch: vi.fn(), isFetching: false,
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}><Cart source="live" mode="real" /></QueryClientProvider>,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://x/primary.jpg");
  });
});
