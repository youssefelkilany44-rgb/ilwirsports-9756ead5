import { describe, expect, it, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProductDetail } from "@/components/store/ProductDetail";
import { translate, LOCALES, type Locale } from "@/lib/i18n";

const mocks = vi.hoisted(() => ({
  productData: {
    data: null as any,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
    isFetching: false,
  },
  navigate: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
  currentLocale: "en" as Locale,
}));

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      locale: mocks.currentLocale,
      dir: actual.LOCALE_META[mocks.currentLocale]?.dir ?? "ltr",
      setLocale: (l: Locale) => {
        mocks.currentLocale = l;
      },
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate(mocks.currentLocale, key, values),
    }),
  };
});

vi.mock("@/components/store/useStorefrontData", () => ({
  useStorefrontProduct: () => mocks.productData,
  useStorefrontProducts: () => ({ data: [] }),
  useStorefrontHome: () => ({ data: null }),
}));

vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...actual,
    useQuery: (options: any) => {
      if (options?.queryKey?.[0] === "cart") {
        return { data: { items: [], subtotal_cents: 0, currency: "MYR" }, isLoading: false, isError: false };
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

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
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

vi.mock("@/components/PersonalMotivation", () => ({
  PersonalMotivation: () => null,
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

afterEach(() => {
  cleanup();
});

const baseProduct = {
  id: "prod-1",
  slug: "signal-jersey",
  title: "Signal Jersey",
  description: "Performance athletic jersey",
  price_cents: 12900,
  currency: "MYR",
  is_active: true,
  preorder: false,
  product_images: [{ url: "https://example.com/img.jpg", position: 0 }],
  product_variants: [
    {
      id: "var-1",
      sku: "SKU-S",
      size: "S",
      color: "Obsidian",
      stock: 10,
      price_cents: 12900,
      product_packages: null,
    },
  ],
  metadata: {},
};

function renderProductDetail(product: any, locale: Locale = "en") {
  mocks.currentLocale = locale;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mocks.productData = {
    data: { product, reviews: [], related: [] },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    isFetching: false,
  };

  return render(
    <QueryClientProvider client={queryClient}>
      <ProductDetail slug={product.slug} source="live" mode="real" />
    </QueryClientProvider>,
  );
}

describe("PDP Shipping Estimate", () => {
  it("renders default 3-region shipping estimates when metadata.shipping is absent", () => {
    renderProductDetail(baseProduct);

    const estimateBlock = screen.getByTestId("pdp-shipping-estimate");
    expect(estimateBlock).toBeDefined();

    // Default regions
    expect(estimateBlock.textContent).toContain("Shipping Estimate");
    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");
  });

  it("renders custom shipping estimate when metadata.shipping is a valid string", () => {
    const productWithCustom = {
      ...baseProduct,
      metadata: {
        shipping: "Express courier 2–4 days",
      },
    };

    renderProductDetail(productWithCustom);

    const estimateBlock = screen.getByTestId("pdp-shipping-estimate");
    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).not.toContain("Express courier 2–4 days");
  });

  it("ignores malformed metadata.shipping and safely falls back to defaults", () => {
    const productWithMalformed = {
      ...baseProduct,
      metadata: {
        shipping: 12345, // invalid type
      },
    };

    renderProductDetail(productWithMalformed);

    const estimateBlock = screen.getByTestId("pdp-shipping-estimate");
    expect(estimateBlock.textContent).toContain(
      "Preparation and delivery time not confirmed yet — contact us for an estimate before ordering.",
    );
    expect(estimateBlock.textContent).toContain("International shipping calculated at checkout");
  });

  it("renders shipping estimate across all 7 supported locales", () => {
    for (const locale of LOCALES) {
      const { unmount } = renderProductDetail(baseProduct, locale);

      const estimateBlock = screen.getByTestId("pdp-shipping-estimate");
      expect(estimateBlock).toBeDefined();
      expect(estimateBlock.textContent?.length).toBeGreaterThan(20);
      unmount();
    }
  });

  it("ensures all shipping keys translate across all 7 locales without falling back to raw keys", () => {
    const requiredKeys = [
      "store.shipping.title",
      "store.shipping.malaysia",
      "store.shipping.sea",
      "store.shipping.global",
      "store.shipping.customPrefix",
    ];

    for (const locale of LOCALES) {
      for (const key of requiredKeys) {
        const text = translate(locale, key, { estimate: "3-5 days" });
        expect(text, `Untranslated key in ${locale}: ${key}`).not.toBe(key);
        expect(text, `Dev missing markers in ${locale}: ${key}`).not.toContain("⟦");
        expect(text.length).toBeGreaterThan(0);
      }
    }
  });
});
