import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  home: {} as Record<string, unknown>,
  refetch: vi.fn(),
  fetching: false,
}));
vi.mock("@/components/store/useStorefrontData", () => ({
  useStorefrontHome: () => ({
    data: state.home,
    isLoading: false,
    isError: false,
    isFetching: state.fetching,
    refetch: state.refetch,
  }),
}));
vi.mock("@/components/store/useStorePresence", () => ({ useStorePresence: () => undefined }));
vi.mock("@/hooks/use-cart-count", () => ({ useCartCount: () => 0 }));
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/feature-flags", () => ({ useFeatureFlag: () => ({ enabled: false }) }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackViewItemList: vi.fn(), trackSelectItem: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    search: _search,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string;
    params?: { slug?: string };
    search?: unknown;
  }) => (
    <a href={String(to).replace("$slug", params?.slug ?? "")} {...props}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/SmartImage", () => ({
  SmartImage: ({
    resizeMode: _resize,
    quality: _quality,
    surface: _surface,
    fetchPriority: _priority,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    resizeMode?: unknown;
    quality?: unknown;
    surface?: unknown;
  }) => <img {...props} />,
}));
vi.mock("@/components/store/WishlistButton", () => ({ WishlistButton: () => null }));
vi.mock("@/components/store/CartDrawer", () => ({ CartDrawer: () => null }));
vi.mock("@/components/store/StoreHeaderShortcuts", () => ({ StoreHeaderShortcuts: () => null }));
vi.mock("@/components/store/StoreTeaser", () => ({ StoreTeaser: () => null }));
vi.mock("@/components/store/PowerUpRail", () => ({ PowerUpRail: () => null }));
vi.mock("@/components/store/ActiveOrderNudge", () => ({ ActiveOrderNudge: () => null }));
vi.mock("@/components/PersonalMotivation", () => ({ PersonalMotivation: () => null }));
vi.mock("@/components/sponsors/SponsorDock", () => ({ SponsorDock: () => null }));
vi.mock("@/components/membership/MemberPrice", () => ({
  MemberPrice: ({ priceCents }: { priceCents: number }) => (
    <span data-testid="hero-price">{priceCents}</span>
  ),
}));
vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({}),
}));
vi.mock("@/components/store/useAddToCartFlow", () => ({
  useAddToCartFlow: () => ({ addVariant: vi.fn(), isPending: false }),
}));

import { Storefront } from "@/components/store/Storefront";
import { track } from "@/lib/analytics";
import { trackViewItemList } from "@/lib/commerce-events";

const product = {
  id: "03000000-0000-4000-8000-000000000101",
  slug: "featured-jersey",
  title: "Public jersey",
  description: null,
  product_kind: "physical",
  price_cents: 7900,
  currency: "MYR",
  status: "published",
  preorder: false,
  product_images: [{ url: "/store/jersey.png", position: 0 }],
  product_variants: [],
};
const section = {
  id: "03000000-0000-4000-8000-000000000102",
  kind: "hero_banner",
  featured_product_id: product.id,
  headline: "Authored launch title",
  sub: "Authored launch description",
  image_url: "/store/authored-desktop.png",
  mobile_image_url: "/store/authored-mobile.png",
  alignment: "right",
  cta_label: "Explore this collection",
  cta_href: "/store",
  sort: 1,
};

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Storefront source="live" mode="real" />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  state.fetching = false;
  state.home = { products: [product], collections: [], sections: [section] };
});
afterEach(cleanup);

describe("R10: authored featured hero uses live public product fallbacks", () => {
  it("preserves authored copy, desktop/mobile artwork, alignment and CTA when a product is selected", () => {
    mount();
    const heading = screen.getByRole("heading", { name: "Authored launch title" });
    const hero = heading.closest("section")!;
    expect(within(hero).getByText("Authored launch description")).toBeTruthy();
    expect(
      within(hero).getByRole("img", { name: "Authored launch title" }).getAttribute("src"),
    ).toBe("/store/authored-desktop.png");
    expect(hero.querySelector("source")?.getAttribute("srcset")).toBe("/store/authored-mobile.png");
    expect(heading.parentElement?.classList.contains("text-right")).toBe(true);
    expect(
      within(hero).getByRole("link", { name: "Explore this collection" }).getAttribute("href"),
    ).toBe("/store");
    expect(within(hero).getByTestId("hero-price").textContent).toBe("7900");
  });

  it("resolves a public featured product outside the capped catalog without adding it to the grid", () => {
    state.home = { products: [], sectionProducts: [product], collections: [], sections: [section] };
    mount();
    expect(screen.getByRole("heading", { name: "Authored launch title" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
  });

  it("respects a different authored public product CTA outside the capped catalog", () => {
    const target = { ...product, id: "03000000-0000-4000-8000-000000000103", slug: "public-guide" };
    state.home = {
      products: [product],
      sectionProducts: [target],
      collections: [],
      sections: [{ ...section, cta_href: "/product/public-guide", cta_label: "Read the guide" }],
    };
    mount();
    const hero = screen.getByRole("heading", { name: section.headline }).closest("section")!;
    expect(within(hero).getByRole("link", { name: "Read the guide" }).getAttribute("href")).toBe(
      "/product/public-guide",
    );
  });

  it("uses product defaults only for fields absent from the authored section", () => {
    state.home = {
      products: [],
      sectionProducts: [product],
      collections: [],
      sections: [
        {
          ...section,
          headline: null,
          sub: null,
          image_url: null,
          mobile_image_url: undefined,
          cta_label: null,
          cta_href: null,
        },
      ],
    };
    mount();
    const hero = screen.getByRole("heading", { name: product.title }).closest("section")!;
    expect(within(hero).getByRole("img", { name: product.title }).getAttribute("src")).toBe(
      "/store/jersey.png",
    );
    expect(
      within(hero).getByText("Explore the product details and available options."),
    ).toBeTruthy();
    expect(
      within(hero).getByRole("link", { name: "store.hero.shopDrop" }).getAttribute("href"),
    ).toBe("/product/featured-jersey");
  });

  it("does not revive an unavailable featured product from authored artwork", () => {
    state.home = { products: [], sectionProducts: [], collections: [], sections: [section] };
    mount();
    expect(screen.queryByRole("heading", { name: section.headline })).toBeNull();
    expect(screen.queryByRole("img", { name: section.headline })).toBeNull();
  });

  it("does not silently retarget an unavailable authored product CTA to the featured product", () => {
    state.home = {
      products: [product],
      collections: [],
      sections: [{ ...section, cta_href: "/product/withdrawn-guide" }],
    };
    mount();
    const hero = screen.getByRole("heading", { name: section.headline }).closest("section")!;
    expect(within(hero).queryByRole("link", { name: section.cta_label })).toBeNull();
  });
});

describe("R10-HERO-01: unavailable homepage content is recoverable", () => {
  it("retains the public grid and known text but hides unknown product heroes and success analytics", () => {
    state.home = {
      products: [product],
      collections: [],
      sections: [
        section,
        {
          id: "released-text",
          kind: "rich_text",
          headline: "Useful information",
          body: "Known released text",
          sort: 2,
        },
      ],
      contentError: { code: "homepage_unavailable", stage: "references" },
    };
    mount();
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText("Some store content is temporarily unavailable")).toBeTruthy();
    expect(screen.getByText("Known released text")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: section.headline })).toBeNull();
    // A catalog card remains, but the unrelated fallback hero must not appear.
    expect(screen.getByTitle(product.title)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: "Retry featured content" }));
    expect(state.refetch).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith(
      "storefront_load_error",
      expect.objectContaining({
        code: "homepage_unavailable",
        stage: "references",
      }),
    );
    expect(vi.mocked(track).mock.calls.map(([name]) => name)).not.toContain("storefront_loaded");
    expect(vi.mocked(track).mock.calls.map(([name]) => name)).not.toContain("store_view");
    expect(trackViewItemList).not.toHaveBeenCalled();
  });

  it("does not invent a default hero when deployment content is unknown", () => {
    state.home = {
      products: [product],
      collections: [],
      sections: [],
      contentError: { code: "homepage_unavailable", stage: "deployment" },
    };
    state.fetching = true;
    mount();
    const retry = screen.getByRole("button", { name: "Retrying featured content" });
    expect((retry as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTitle(product.title)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
    expect(trackViewItemList).not.toHaveBeenCalled();
  });

  it("still uses the default public hero after a successful empty homepage read", () => {
    state.home = { products: [product], collections: [], sections: [] };
    mount();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTitle(product.title)).toBeTruthy();
    expect(screen.getByRole("heading", { name: product.title })).toBeTruthy();
    expect(track).toHaveBeenCalledWith("storefront_loaded", expect.objectContaining({ count: 1 }));
  });
});

describe("R10-E-01: lettered featured UUID rendering", () => {
  const id = "abcdefab-cdef-4abc-8def-abcdefabcdef";
  it.each(["ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF", "AbCdEfAb-cDeF-4aBc-8DeF-AbCdEfAbCdEf"])(
    "keeps authored settings for outside-grid public UUID %s",
    (authoredId) => {
      const featured = {
        ...product,
        id,
        slug: "lettered-public-jersey",
        title: "Outside-grid public jersey",
      };
      state.home = {
        products: [product],
        sectionProducts: [featured],
        collections: [],
        sections: [{ ...section, featured_product_id: authoredId }],
      };
      mount();
      const heading = screen.getByRole("heading", { name: section.headline });
      const hero = heading.closest("section")!;
      expect(within(hero).getByText(section.sub)).toBeTruthy();
      expect(within(hero).getByRole("img", { name: section.headline }).getAttribute("src")).toBe(
        section.image_url,
      );
      expect(hero.querySelector("source")?.getAttribute("srcset")).toBe(section.mobile_image_url);
      expect(heading.parentElement?.classList.contains("text-right")).toBe(true);
      expect(within(hero).getByRole("link", { name: section.cta_label }).getAttribute("href")).toBe(
        section.cta_href,
      );
      expect(within(hero).getByTestId("hero-price").textContent).toBe(String(featured.price_cents));
      expect(screen.getByTitle(product.title)).toBeTruthy();
      expect(screen.queryByTitle(featured.title)).toBeNull();
      expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
    },
  );

  it("does not revive an authored hero for a missing uppercase public UUID", () => {
    state.home = {
      products: [],
      sectionProducts: [],
      collections: [],
      sections: [{ ...section, featured_product_id: id.toUpperCase() }],
    };
    mount();
    expect(screen.queryByRole("heading", { name: section.headline })).toBeNull();
    expect(screen.queryByRole("img", { name: section.headline })).toBeNull();
    expect(screen.queryByRole("link", { name: section.cta_label })).toBeNull();
  });
});
