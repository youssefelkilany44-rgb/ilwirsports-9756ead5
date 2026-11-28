import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Storefront } from "@/components/store/Storefront";
import { Cart } from "@/components/store/Cart";
import { ProductDetail } from "@/components/store/ProductDetail";

const mocks = vi.hoisted(() => ({
  storefrontData: {
    data: null as any,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
    isFetching: false,
  },
  productData: {
    data: null as any,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
    isFetching: false,
  },
  cartData: {
    data: null as any,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
    isFetching: false,
  },
  navigate: vi.fn(),
  user: { id: "user-test" } as { id: string } | null,
}));

vi.mock("@/components/store/useStorefrontData", () => ({
  useStorefrontHome: () => mocks.storefrontData,
  useStorefrontProduct: () => mocks.productData,
  useStorefrontProducts: () => ({ data: [] }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: any) => {
      if (options?.queryKey?.[0] === "cart") {
        return mocks.cartData;
      }
      if (options?.queryKey?.[0] === "rewards") {
        return { data: { rewards: [], level: 0 } };
      }
      if (options?.queryKey?.[0] === "store-offers") {
        return { data: { gwp: null, tiers: [] } };
      }
      return { data: null, isLoading: false, isError: false };
    },
    useMutation: () => ({
      mutate: vi.fn(),
      isPending: false,
    }),
  };
});

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});
vi.mock("@/components/PersonalMotivation", () => ({
  PersonalMotivation: () => null,
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ preloadRoute: async () => undefined }),
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
  useLocation: () => ({ pathname: "/cart", state: {} }),
}));

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock("@/lib/analytics", () => ({
  track: vi.fn(),
}));

vi.mock("@/lib/commerce-events", () => ({
  trackViewItem: vi.fn(),
  trackViewItemList: vi.fn(),
  trackSelectItem: vi.fn(),
}));

vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string | number>) => {
      if (!values) return key;
      let out = key;
      for (const [k, v] of Object.entries(values)) {
        out += ` [${k}:${v}]`;
      }
      return out;
    },
  }),
}));

vi.mock("@/components/SmartImage", () => ({
  SmartImage: (props: any) => React.createElement("img", props),
}));

vi.mock("@/components/store/WishlistButton", () => ({
  WishlistButton: () => null,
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

vi.mock("@/components/sponsors/SponsorDock", () => ({
  SponsorDock: () => null,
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
  filterEnabledBadges: (b: any) => b ?? [],
  useBadgeDebug: () => false,
  useBadgeSettings: () => () => true,
}));

const mockProduct = {
  id: "prod-1",
  slug: "signal-jersey",
  title: "Signal Jersey",
  description: "Elite match jersey",
  price_cents: 12000,
  currency: "MYR",
  preorder: false,
  product_images: [{ url: "https://example.com/jersey.jpg", position: 0 }],
  product_variants: [
    { id: "var-1", size: "M", stock: 10, price_cents: 12000 },
  ],
  metadata: null,
};

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("Store resilience states (loading → error → empty → content)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  describe("Surface 1: Storefront", () => {
    it("renders loading state with aria-busy", () => {
      mocks.storefrontData = {
        data: null,
        isLoading: true,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Storefront source="live" mode="real" />);
      const loading = screen.getByTestId("store-loading");
      expect(loading).toBeInTheDocument();
      expect(loading).toHaveAttribute("aria-busy", "true");
    });

    it("renders error state with retry button and calls refetch", () => {
      const refetchSpy = vi.fn();
      mocks.storefrontData = {
        data: null,
        isLoading: false,
        isError: true,
        error: new Error("Network timeout"),
        refetch: refetchSpy,
        isFetching: false,
      };

      renderWithClient(<Storefront source="live" mode="real" />);
      const errorEl = screen.getByTestId("store-error");
      expect(errorEl).toBeInTheDocument();
      expect(screen.getByText("Network timeout")).toBeInTheDocument();

      const retryBtn = screen.getByRole("button", { name: /common\.retry/i });
      fireEvent.click(retryBtn);
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    });

    it("renders empty state when products is empty", () => {
      mocks.storefrontData = {
        data: { products: [], collections: [], sections: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Storefront source="live" mode="real" />);
      expect(screen.getByTestId("store-empty")).toBeInTheDocument();
    });

    it("enforces precedence: loading wins over error", () => {
      mocks.storefrontData = {
        data: null,
        isLoading: true,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Storefront source="live" mode="real" />);
      expect(screen.getByTestId("store-loading")).toBeInTheDocument();
      expect(screen.queryByTestId("store-error")).not.toBeInTheDocument();
    });

    it("enforces precedence: error wins over empty", () => {
      mocks.storefrontData = {
        data: { products: [], collections: [], sections: [] },
        isLoading: false,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Storefront source="live" mode="real" />);
      expect(screen.getByTestId("store-error")).toBeInTheDocument();
      expect(screen.queryByTestId("store-empty")).not.toBeInTheDocument();
    });
  });

  describe("Surface 2: Cart", () => {
    it("renders loading state with aria-busy", () => {
      mocks.cartData = {
        data: null,
        isLoading: true,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Cart source="live" mode="real" />);
      const loading = screen.getByTestId("cart-loading");
      expect(loading).toBeInTheDocument();
      expect(loading).toHaveAttribute("aria-busy", "true");
    });

    it("renders error state with retry button and calls refetch", () => {
      const refetchSpy = vi.fn();
      mocks.cartData = {
        data: null,
        isLoading: false,
        isError: true,
        error: new Error("Cart unavailable"),
        refetch: refetchSpy,
        isFetching: false,
      };

      renderWithClient(<Cart source="live" mode="real" />);
      const errorEl = screen.getByTestId("cart-error");
      expect(errorEl).toBeInTheDocument();
      expect(screen.getByText("Cart unavailable")).toBeInTheDocument();

      const retryBtn = screen.getByRole("button", { name: /common\.tryAgain/i });
      fireEvent.click(retryBtn);
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    });

    it("renders empty state when items is empty", () => {
      mocks.cartData = {
        data: { items: [], subtotal_cents: 0, currency: "MYR" },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Cart source="live" mode="real" />);
      expect(screen.getByTestId("cart-empty")).toBeInTheDocument();
    });

    it("enforces precedence: loading wins over error", () => {
      mocks.cartData = {
        data: null,
        isLoading: true,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Cart source="live" mode="real" />);
      expect(screen.getByTestId("cart-loading")).toBeInTheDocument();
      expect(screen.queryByTestId("cart-error")).not.toBeInTheDocument();
    });

    it("enforces precedence: error wins over empty", () => {
      mocks.cartData = {
        data: { items: [], subtotal_cents: 0, currency: "MYR" },
        isLoading: false,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<Cart source="live" mode="real" />);
      expect(screen.getByTestId("cart-error")).toBeInTheDocument();
      expect(screen.queryByTestId("cart-empty")).not.toBeInTheDocument();
    });
  });

  describe("Surface 3: ProductDetail", () => {
    it("renders loading state with aria-busy", () => {
      mocks.productData = {
        data: null,
        isLoading: true,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="signal-jersey" source="live" mode="real" />);
      const loading = screen.getByTestId("pdp-loading");
      expect(loading).toBeInTheDocument();
      expect(loading).toHaveAttribute("aria-busy", "true");
    });

    it("renders error state with retry button and calls refetch", () => {
      const refetchSpy = vi.fn();
      mocks.productData = {
        data: null,
        isLoading: false,
        isError: true,
        error: new Error("Product fetch failed"),
        refetch: refetchSpy,
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="signal-jersey" source="live" mode="real" />);
      const errorEl = screen.getByTestId("pdp-error");
      expect(errorEl).toBeInTheDocument();
      expect(screen.getByText("Product fetch failed")).toBeInTheDocument();

      const retryBtn = screen.getByRole("button", { name: /common\.retry/i });
      fireEvent.click(retryBtn);
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    });

    it("renders empty/not found state when product is null", () => {
      mocks.productData = {
        data: { product: null, reviews: [], related: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="non-existent" source="live" mode="real" />);
      expect(screen.getByTestId("pdp-empty")).toBeInTheDocument();
      expect(screen.getByText("store.pdp.notFound")).toBeInTheDocument();
    });

    it("renders product content when product data is present", () => {
      mocks.productData = {
        data: { product: mockProduct, reviews: [], related: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="signal-jersey" source="live" mode="real" />);
      expect(screen.getAllByText("Signal Jersey").length).toBeGreaterThan(0);
      expect(screen.queryByTestId("pdp-loading")).not.toBeInTheDocument();
      expect(screen.queryByTestId("pdp-error")).not.toBeInTheDocument();
      expect(screen.queryByTestId("pdp-empty")).not.toBeInTheDocument();
    });

    it("survives a loading → loaded transition without a hooks-order crash", () => {
      // Regression: a useEffect declared AFTER the loading early-return meant the
      // loaded render ran more hooks than the loading render, throwing "Rendered
      // more hooks than during the previous render" on client-side navigation.
      // Same-mount transition (rerender) is what reproduces it; separate mounts
      // (the tests above) do not.
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      mocks.productData = {
        data: null,
        isLoading: true,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };
      const { rerender } = render(
        <QueryClientProvider client={client}>
          <ProductDetail slug="signal-jersey" source="live" mode="real" />
        </QueryClientProvider>,
      );
      expect(screen.getByTestId("pdp-loading")).toBeInTheDocument();

      // Data arrives on the SAME mount — this is where the misplaced hook threw.
      mocks.productData = {
        data: { product: mockProduct, reviews: [], related: [] },
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        isFetching: false,
      };
      expect(() =>
        rerender(
          <QueryClientProvider client={client}>
            <ProductDetail slug="signal-jersey" source="live" mode="real" />
          </QueryClientProvider>,
        ),
      ).not.toThrow();
      expect(screen.getAllByText("Signal Jersey").length).toBeGreaterThan(0);
    });

    it("enforces precedence: loading wins over error", () => {
      mocks.productData = {
        data: null,
        isLoading: true,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="signal-jersey" source="live" mode="real" />);
      expect(screen.getByTestId("pdp-loading")).toBeInTheDocument();
      expect(screen.queryByTestId("pdp-error")).not.toBeInTheDocument();
    });

    it("enforces precedence: error wins over empty", () => {
      mocks.productData = {
        data: { product: null, reviews: [], related: [] },
        isLoading: false,
        isError: true,
        error: new Error("Failed"),
        refetch: vi.fn(),
        isFetching: false,
      };

      renderWithClient(<ProductDetail slug="signal-jersey" source="live" mode="real" />);
      expect(screen.getByTestId("pdp-error")).toBeInTheDocument();
      expect(screen.queryByTestId("pdp-empty")).not.toBeInTheDocument();
    });
  });
});
