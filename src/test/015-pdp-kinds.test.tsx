/**
 * Spec 015 T025 (FR-A01) — the PDP renders the right controls per product kind:
 *  − `digital_download`: format/size + "Instant download after payment", no size
 *    picker and no shipping/delivery row;
 *  − `external_link`: an external-link CTA (`target="_blank"`,
 *    `rel="noopener noreferrer"`) and no add-to-bag;
 *  − a free line (`billing_model='free'`): the primary CTA reads "Get it free"
 *    and carries the `data-free-claim` hook the T031 claim flow attaches to;
 *  − a physical product is unchanged.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
vi.mock("@/lib/store-reviews.functions", () => ({ submitProductReview: vi.fn() }));
vi.mock("@/lib/commerce-quote.functions", () => ({
  getCommerceQuote: vi.fn(async () => null),
  getGuestCommerceQuote: vi.fn(async () => null),
}));
vi.mock("@/lib/store-preview.functions", () => ({
  getPreviewCommerceQuote: vi.fn(async () => null),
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
vi.mock("@/lib/commerce-events", () => ({ trackViewItem: vi.fn() }));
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
vi.mock("@/components/store/useAddToCartFlow", () => ({
  useAddToCartFlow: () => ({ addVariant: mocks.addVariant, isPending: false, error: null }),
}));

import { ProductDetail } from "@/components/store/ProductDetail";

function fixture(extra: Record<string, unknown>) {
  return {
    product: {
      id: "product-1",
      slug: "alpha-jersey",
      title: "Alpha Jersey",
      price_cents: 8900,
      currency: "MYR",
      product_images: [{ url: "/alpha.jpg", position: 0 }],
      product_variants: [{ id: "var-1", size: "M", stock: 5 }],
      description: "Elite performance jersey.",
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

beforeEach(() => {
  mocks.navigate.mockReset();
  mocks.track.mockReset();
  mocks.addVariant.mockReset().mockResolvedValue({ status: "added", variantId: "var-1" });
  mocks.user = { id: "user-1" };
});
afterEach(() => cleanup());

describe("015 PDP product kinds", () => {
  it("digital_download shows format/size + instant download and no size picker or delivery row", () => {
    renderPDP(
      fixture({
        product_kind: "digital_download",
        metadata: { format: "PDF", file_size: "2 MB" },
        product_variants: [{ id: "var-1", size: null, stock: 1 }],
      }),
    );
    const info = screen.getByTestId("pdp-digital-info");
    expect(info).toHaveTextContent("store.pdp.instantDownload");
    expect(info).toHaveTextContent("PDF");
    expect(info).toHaveTextContent("2 MB");
    // No size picker and no shipping/delivery row for a download.
    expect(screen.queryByText("product.selectSize")).toBeNull();
    expect(screen.queryByTestId("pdp-shipping-estimate")).toBeNull();
  });

  it("external_link shows a safe external CTA and no add-to-bag", () => {
    renderPDP(
      fixture({
        product_kind: "external_link",
        external_url: "https://example.com/guide",
        product_variants: [{ id: "var-1", size: null, stock: 1 }],
      }),
    );
    const cta = screen.getByTestId("pdp-external-cta");
    expect(cta).toHaveAttribute("href", "https://example.com/guide");
    expect(cta).toHaveAttribute("target", "_blank");
    expect(cta).toHaveAttribute("rel", "noopener noreferrer");
    // Never added to the bag: no primary add-to-cart control is rendered.
    expect(screen.queryAllByTestId("pdp-primary-cta")).toHaveLength(0);
  });

  it("a free line's primary CTA reads 'Get it free' and exposes the claim hook", () => {
    renderPDP(
      fixture({
        product_kind: "physical",
        billing_model: "free",
        price_cents: 0,
        product_variants: [{ id: "var-1", size: "M", stock: 5 }],
      }),
    );
    const ctas = screen.getAllByTestId("pdp-primary-cta");
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) {
      expect(cta).toHaveAttribute("data-free-claim", "true");
      expect(cta).toHaveTextContent("store.pdp.getItFree");
    }
  });

  it("a physical product is unchanged (add to cart, size picker, no kind surfaces)", () => {
    renderPDP(fixture({ product_kind: "physical" }));
    const ctas = screen.getAllByTestId("pdp-primary-cta");
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) {
      expect(cta).not.toHaveAttribute("data-free-claim");
      expect(cta).toHaveTextContent("store.pdp.addToCart");
    }
    expect(screen.getAllByText("product.selectSize").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("pdp-digital-info")).toBeNull();
    expect(screen.queryByTestId("pdp-external-cta")).toBeNull();
  });

  // PHD5-005 — a free digital line (MYR 0.00, download) must not promise an
  // "after payment" download, and no digital line may show the physical
  // jersey fit/fabric/care FAQ.
  it("PHD5-005: free digital download never says 'after payment' and shows no physical FAQ", () => {
    renderPDP(
      fixture({
        product_kind: "digital_download",
        billing_model: "free",
        price_cents: 0,
        metadata: { format: "PDF" },
        product_variants: [{ id: "var-1", size: null, stock: 1 }],
      }),
    );
    const info = screen.getByTestId("pdp-digital-info");
    expect(info).toHaveTextContent("store.pdp.instantDownloadFree");
    expect(info.textContent ?? "").not.toMatch(/store\.pdp\.instantDownload(?!Free)/);
    const faq = screen.getByTestId("pdp-faq");
    expect(faq).not.toHaveTextContent("store.pdp.faq.fabric");
    expect(faq).not.toHaveTextContent("store.pdp.faq.care");
    expect(faq).not.toHaveTextContent("store.pdp.faq.fit");
    expect(faq).toHaveTextContent("store.pdp.faq.digitalAccess.question");
  });

  it("PHD5-005: paid digital download keeps the after-payment copy but no physical FAQ", () => {
    renderPDP(
      fixture({
        product_kind: "digital_download",
        price_cents: 1500,
        product_variants: [{ id: "var-1", size: null, stock: 1 }],
      }),
    );
    expect(screen.getByTestId("pdp-digital-info")).toHaveTextContent("store.pdp.instantDownload");
    const faq = screen.getByTestId("pdp-faq");
    expect(faq).not.toHaveTextContent("store.pdp.faq.fabric");
    expect(faq).not.toHaveTextContent("store.pdp.faq.care");
  });

  it("PHD5-005: a physical product still shows the fit/fabric/care FAQ", () => {
    renderPDP(fixture({ product_kind: "physical" }));
    const faq = screen.getByTestId("pdp-faq");
    expect(faq).toHaveTextContent("store.pdp.faq.fabric.question");
    expect(faq).toHaveTextContent("store.pdp.faq.care.question");
  });
});
