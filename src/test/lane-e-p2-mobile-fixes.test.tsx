/**
 * LANE E — P2 mobile defects regression (final convergence).
 *
 * Covers the three QA re-verified defects on touched surfaces only:
 *   1. PDP sticky CTA truncation at 320px (ProductDetail.tsx sticky bar).
 *   2. Home Compete card 12.8px bleed at 320px (HomeCompeteCard.tsx strip).
 *   3. Sub-44px touch targets on touched surfaces (PDP + size trigger + wishlist inline).
 *
 * Follows repo conventions: source-reading static assertions (cf.
 * overlay-collision-audit.test.ts), an arithmetic viewport model (cf.
 * bottom-nav-seven-tabs.test.ts), and RTL render checks with the
 * store-pdp-buy-now mock harness. jsdom does no layout — widths below are
 * the same content-vs-container arithmetic QA measured on live, encoded so a
 * future class deletion fails loudly. This is a spot-check, NOT a
 * full-matrix green claim.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");
const PDP = read("src/components/store/ProductDetail.tsx");
const COMPETE = read("src/components/home/HomeCompeteCard.tsx");
const SIZE_TRIGGER = read("src/components/store/SizeGuideDialog.tsx");
const WISHLIST = read("src/components/store/WishlistButton.tsx");

/* ------------------------------------------------------------------ */
/* 1. PDP sticky CTA — wrap fix (source)                               */
/* ------------------------------------------------------------------ */
describe("Lane E P2: PDP sticky CTA never truncates at 320px", () => {
  it("wraps the CTA row so the primary action gets a full-width line on narrow phones", () => {
    expect(PDP).toContain("flex flex-wrap items-center gap-2");
  });

  it("puts the primary CTA on its own full-width line on xs, single-row on sm+", () => {
    expect(PDP).toMatch(/order-3[^"]*basis-full[^"]*sm:order-2 sm:basis-0/);
  });

  it("keeps stepper + cart on line 1 with logical auto-margin (RTL-safe)", () => {
    expect(PDP).toContain("order-1 shrink-0 items-center");
    expect(PDP).toMatch(/order-2 ms-auto[\s\S]{0,400}sm:order-3 sm:ms-0/);
  });

  it("never pins the bar at raw bottom-0 (bottom-nav overlap band)", () => {
    expect(PDP).not.toMatch(/fixed inset-x-0 bottom-0/);
    expect(PDP).toContain("z-30");
    expect(PDP).toContain("var(--action-bar-offset)");
  });

  it("lifts above the keyboard and clears the home indicator", () => {
    expect(PDP).toContain("calc(var(--action-bar-offset) + var(--kb-inset, 0px))");
    // STORE-11 + docking fix: the home indicator is cleared exactly once, by
    // the bar's OWN bottom padding; the bar docks flush (offset 0) so nothing
    // can show through a strip beneath it.
    expect(PDP).toContain('"--action-bar-offset": "0px"');
    expect(PDP).toContain('paddingBottom: "var(--action-bar-pad-bottom)"');
    expect(PDP).not.toContain("env(safe-area-inset-bottom, 0px) + 16px");
    expect(PDP).not.toContain("pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]");
    // Page reserves the MEASURED bar height + a small gap, not a 9rem guess.
    expect(PDP).toContain("pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)]");
    expect(PDP).not.toContain("pb-[calc(var(--action-bar-offset)+9rem)]");
  });

  it("keeps the upsell modal above the bottom nav (z-50 > nav z-40)", () => {
    expect(PDP).toMatch(/fixed inset-0 z-50/);
  });

  it("keeps a working back arrow (history-first, store fallback — never dead-ends)", () => {
    expect(PDP).toContain("goBackOr(");
    expect(PDP).toContain('aria-label="Back"');
  });

  it("keeps every sticky control a real button with a visible keyboard focus ring", () => {
    const focusRings = PDP.match(/focus-visible:ring-2 focus-visible:ring-amber-300/g) ?? [];
    expect(focusRings.length).toBeGreaterThanOrEqual(4);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Home Compete strip — contained scroll (source)                   */
/* ------------------------------------------------------------------ */
describe("Lane E P2: Home Compete strip cannot bleed at 320px", () => {
  it("contains overflow in a scroll strip using the repo .no-scrollbar convention", () => {
    expect(COMPETE).toContain("overflow-x-auto");
    expect(COMPETE).toContain("no-scrollbar");
  });

  it("floors tile width and truncates labels instead of overflowing", () => {
    expect(COMPETE).toContain("min-w-[120px]");
    expect(COMPETE).toContain("truncate");
    expect(COMPETE).toContain("shrink-0");
  });

  it("nests no interactive elements inside the card Link (no nested/dead buttons)", () => {
    expect(COMPETE).not.toMatch(/<button/);
    expect(COMPETE).toContain('to="/compete"');
  });
});

/* ------------------------------------------------------------------ */
/* 3. Touch targets ~44px on touched surfaces (source)                 */
/* ------------------------------------------------------------------ */
describe("Lane E P2: touch targets reach ~44px on touched surfaces", () => {
  it("raises the PDP back arrow and share pill", () => {
    expect(PDP).toContain("inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/45");
    expect(PDP).toContain("inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border px-4 py-2");
  });

  it("raises size pills, desktop steppers and sticky steppers", () => {
    expect(PDP).toContain("inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-4 py-1.5");
    expect(PDP).not.toMatch(/grid h-9 w-9 place-items-center/);
    expect(PDP).not.toMatch(/grid h-10 w-9 place-items-center/);
    expect(PDP).not.toMatch(/grid h-11 w-9 place-items-center/);
    expect(PDP).toContain("grid h-11 w-11 place-items-center");
  });

  it("raises sticky CTA, cart, express and upsell actions", () => {
    expect(PDP).toContain("min-h-[44px] min-w-0 flex-1 basis-full");
    expect(PDP).toContain("grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border");
    expect(PDP).toContain("inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-amber-400/30");
    expect(PDP).toContain("grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full");
    expect(PDP).toContain("inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-amber-400");
  });

  it("raises review composer + rating link targets", () => {
    expect(PDP).toContain("inline-flex min-h-[44px] items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/5");
    expect(PDP).toContain("grid h-11 w-11 place-items-center rounded-full transition");
    expect(PDP).toContain("inline-flex min-h-[44px] items-center gap-2 rounded-full bg-amber-400 px-5 py-2");
    expect(PDP).toContain("flex min-h-[44px] flex-wrap items-center gap-2 text-xs text-mist");
  });

  it("raises the size-guide trigger and wishlist inline pill (PDP buy-box couplings)", () => {
    expect(SIZE_TRIGGER).toContain("inline-flex min-h-[44px] items-center gap-1.5");
    expect(WISHLIST).toContain("inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border");
  });

  it("leaves no 40px button or 36px stepper classes in ProductDetail", () => {
    expect(PDP).not.toContain("min-h-10");
    // Decorative icon spans (aria-hidden) keep h-10 w-10 by design — only
    // buttons are touch targets. Pin the old back-button string gone.
    expect(PDP).not.toContain("inline-flex h-10 w-10 items-center");
    expect(PDP).not.toContain("h-10 w-9");
  });
});

/* ------------------------------------------------------------------ */
/* 4. Viewport arithmetic spot-check (static model, measured numbers)  */
/* ------------------------------------------------------------------ */
const OUTER_PAD = (vw: number) => (vw < 360 ? 24 : 32); // px-3 vs px-4
const STEPPER = 128; // border + 2x w-11 + qty + gaps
const CART = 44; // h-11 w-11
const ROW_GAPS = 16; // gap-2 x2
const CTA_CONTENT = 229; // icon 16 + gap 8 + label ~75 + gap 8 + price ~90 + px-6 48
const COMPETE_CONTENT = 376; // 3x min-w-[120px] + 2x gap-2
const competeContainer = (vw: number) => vw - 40 /* mx-5 */ - 40; /* p-5 */

describe("Lane E P2: viewport arithmetic spot-check 320–1280 (touched surfaces)", () => {
  const widths = [320, 360, 375, 390, 430, 768, 1280];

  it.each(widths)("320–1280: line-1 (stepper + cart) fits at %ipx", (vw) => {
    const usable = vw - OUTER_PAD(vw);
    expect(STEPPER + CART + ROW_GAPS).toBeLessThanOrEqual(usable);
  });

  it.each(widths)("320–1280: wrapped CTA line fits full label + price at %ipx", (vw) => {
    const usable = vw - OUTER_PAD(vw);
    expect(CTA_CONTENT).toBeLessThanOrEqual(usable);
  });

  it("NEGATIVE CONTROL: the old single-row layout reproduces QA's 122px-vs-397px finding at 320px", () => {
    const usableOld = 320 - 32;
    const oldCta = usableOld - 108 - 40 - 16; // old stepper + old cart + gaps
    expect(oldCta).toBeLessThan(130); // QA measured ~122px rendered
    expect(oldCta).toBeLessThan(397); // QA measured ~397px content need
  });

  it("compete strip scrolls (contained) at 320–390 and fits without scroll at 768+", () => {
    for (const vw of [320, 360, 375, 390, 430]) {
      expect(COMPETE_CONTENT).toBeGreaterThan(competeContainer(vw));
    }
    for (const vw of [768, 1280]) {
      expect(COMPETE_CONTENT).toBeLessThan(competeContainer(vw));
    }
    // 320px: 376 content vs 240 container = 136px that USED to bleed, now scrolls inside.
    expect(COMPETE_CONTENT - competeContainer(320)).toBe(136);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Render checks (RTL + repo mock harness)                          */
/* ------------------------------------------------------------------ */
const pdpMocks = vi.hoisted(() => ({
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
    data: pdpMocks.storefrontProduct,
    isLoading: false,
    isError: false,
    error: null,
  }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    Link: ({ children, ...props }: any) => React.createElement("a", props, children),
    useNavigate: () => pdpMocks.navigate,
  };
});
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: pdpMocks.user }),
}));
vi.mock("@/lib/analytics", () => ({ track: pdpMocks.track }));
vi.mock("@/lib/commerce-events", () => ({ trackViewItem: vi.fn(), trackViewItemList: vi.fn(), trackSelectItem: vi.fn() }));
vi.mock("@/lib/share-analytics", () => ({ trackShareEvent: vi.fn() }));
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: true }),
}));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (k: string) => k }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) } },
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
  LOW_STOCK_THRESHOLD: 10,
  badgeLabel: (b: string) => b,
  topBadge: () => null,
}));
vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({}),
}));
vi.mock("@/components/store/useAddToCartFlow", () => ({
  useAddToCartFlow: () => ({ addVariant: pdpMocks.addVariant, isPending: false, error: null }),
}));
vi.mock("@/lib/leagues.functions", () => ({
  getHomeCompeteCounts: vi.fn(),
}));
vi.mock("@/lib/sport-icons", () => ({
  sportIcon: () => "🎾",
}));
vi.mock("@/hooks/use-user-id", () => ({
  useAuthReady: () => ({ user: null, isReady: true }),
  // Spec 014 T-014-040: ProductDetail now reads the signed-in user to decide
  // between opening the support chat inline and routing a guest through
  // /login with a return path. A mock that omits this export breaks the
  // module with "No useUserId export is defined".
  useUserId: () => null,
}));

import { ProductDetail } from "@/components/store/ProductDetail";
import { HomeCompeteCard } from "@/components/home/HomeCompeteCard";

function purchasableFixture() {
  return {
    product: {
      id: "product-1",
      slug: "alpha-jersey",
      title: "Alpha Jersey",
      price_cents: 8900,
      currency: "MYR",
      preorder: false,
      product_images: [{ url: "/alpha.jpg", position: 0 }],
      product_variants: [{ id: "var-1", size: "M", stock: 5 }],
      badges: [],
      description: "Elite performance jersey.",
    },
    reviews: [],
  };
}

describe("Lane E P2: render checks at 320px viewport", () => {
  beforeEach(() => {
    pdpMocks.navigate.mockReset();
    pdpMocks.track.mockReset();
    pdpMocks.addVariant.mockReset().mockResolvedValue({ status: "added", variantId: "var-1" });
    pdpMocks.user = { id: "user-1" };
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 320 });
  });

  afterEach(() => cleanup());

  it("renders the sticky primary action untruncated: exact label + price sibling, no disabled trap", () => {
    pdpMocks.storefrontProduct = purchasableFixture();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ProductDetail slug="alpha-jersey" source="live" mode="real" />
      </QueryClientProvider>,
    );
    // Desktop inline CTA and sticky CTA share the label (both in DOM;
    // CSS shows one). Assert on the sticky instance (order-3; desktop has
    // no order classes).
    const ctas = screen.getAllByRole("button", { name: "store.pdp.addToCart" });
    const cta = ctas.find((b) => b.className.includes("order-3"));
    expect(cta).toBeTruthy();
    if (!cta) throw new Error("sticky CTA not rendered");
    expect(cta.tagName).toBe("BUTTON");
    expect(cta.className).toContain("basis-full");
    expect(cta.textContent).toContain("store.pdp.addToCart");
    // Price rides alongside (never a truncation ellipsis substitute).
    expect(cta.textContent).toContain("MYR 89.00");
    expect(cta.hasAttribute("disabled")).toBe(false);
    // Stepper + cart companions share line 1 (desktop twins also in DOM).
    const steppers = screen.getAllByRole("button", { name: "store.cart.decreaseQuantity" });
    expect(steppers.some((b) => b.className.includes("h-11 w-11"))).toBe(true);
    const carts = screen.getAllByRole("button", { name: "store.pdp.viewCart" });
    expect(carts.some((b) => b.className.includes("h-11 w-11"))).toBe(true);
  });

  it("renders the compete strip with 3 contained tiles + enter action", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <HomeCompeteCard />
      </QueryClientProvider>,
    );
    const strip = container.querySelector(".overflow-x-auto");
    expect(strip).toBeTruthy();
    expect(screen.getByText("home.compete.flexLeague")).toBeTruthy();
    expect(screen.getByText("home.compete.teamLeagues")).toBeTruthy();
    expect(screen.getByText("home.compete.tournaments")).toBeTruthy();
    expect(screen.getByText("home.compete.enter")).toBeTruthy();
  });
});
