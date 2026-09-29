import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";
import { personalizationDraftKey, reconcilePersonalizationActor } from "@/lib/personalization-draft-session";

const mocks = vi.hoisted(() => ({
  storefrontProduct: null as any,
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
  authConfirmed: true,
  actorRevision: 0,
  addVariant: vi.fn(),
  quoteResponder: null as null | ((request: any) => any),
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

vi.mock("@/lib/commerce-quote.functions", () => ({
  getCommerceQuote: vi.fn(async ({ data }: any) => mocks.quoteResponder?.(data) ?? null),
  getGuestCommerceQuote: vi.fn(async ({ data }: any) => mocks.quoteResponder?.(data) ?? null),
}));

vi.mock("@/lib/store-preview.functions", () => ({
  getPreviewCommerceQuote: vi.fn(async ({ data }: any) => mocks.quoteResponder?.(data) ?? null),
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
  useAuth: () => ({ user: mocks.user, authConfirmed: mocks.authConfirmed, actorRevision: mocks.actorRevision }),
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

function renderPDP(fixture: ReturnType<typeof createProductFixture>, source: "live" | "preview" = "live") {
  mocks.storefrontProduct = fixture;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProductDetail slug="alpha-jersey" source={source} mode={source === "preview" ? "sandbox" : "real"} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  mocks.navigate.mockReset();
  mocks.track.mockReset();
  mocks.addVariant.mockReset().mockResolvedValue({ status: "added", variantId: "var-1" });
  mocks.user = { id: "user-1" };
  mocks.authConfirmed = true;
  mocks.actorRevision = 0;
  mocks.quoteResponder = null;
});

afterEach(() => cleanup());

describe("ProductDetail buy-now vs add-to-cart routing", () => {
  const revision = "11111111-1111-1111-1111-111111111111";
  function personalizedFixture() {
    const fixture = createProductFixture({ variants: [{ id: "var-1", size: "M", stock: 5 }, { id: "var-2", size: "L", stock: 5 }] });
    Object.assign(fixture.product, { slug: "ilwir-obsidian-energy",
      customer_input_schema: { ...OBSIDIAN_INPUT_PRESET, revision } });
    return fixture;
  }

  it("does not restore a guest's print before the session is confirmed", () => {
    mocks.user = null;
    mocks.authConfirmed = false;
    window.sessionStorage.setItem(personalizationDraftKey(null, "product-1", revision), JSON.stringify({
      personalization_mode: "name_number", printed_name: "PRIVATE", player_number: "07" }));
    renderPDP(personalizedFixture());
    expect(screen.queryByDisplayValue("PRIVATE")).toBeNull();
    expect(screen.getByRole("button", { name: "Name + number" })).toBeDisabled();
    expect(screen.getAllByTestId("pdp-primary-cta").every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
  });

  it("restores the exact print, size and quantity after remount", async () => {
    const fixture = personalizedFixture();
    const first = renderPDP(fixture);
    fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
    fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "yusuf" } });
    fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
    fireEvent.click(screen.getByRole("button", { name: "L" }));
    fireEvent.click(screen.getAllByRole("button", { name: "store.cart.increaseQuantity:" })[0]);
    const draftKey = personalizationDraftKey("user-1", "product-1", revision);
    await waitFor(() => expect(JSON.parse(window.sessionStorage.getItem(draftKey)!).values.player_number).toBe("07"));
    first.unmount();
    renderPDP(fixture);
    expect(screen.getByLabelText("Printed name")).toHaveValue("YUSUF");
    expect(screen.getByLabelText("Player number")).toHaveValue("07");
    expect(screen.getByRole("button", { name: "L" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Kit personalization" }).querySelector("dl")).toHaveTextContent("Quantity2");
    expect(JSON.parse(window.sessionStorage.getItem(draftKey)!)).toMatchObject({ variant_id: "var-2", quantity: 2 });
  });

  it("clears the mounted print when the confirmed account switches", () => {
    reconcilePersonalizationActor("user-1", undefined);
    const fixture = personalizedFixture();
    const view = renderPDP(fixture);
    fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
    fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "YUSUF" } });
    reconcilePersonalizationActor("user-2", "user-1");
    mocks.user = { id: "user-2" };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    view.rerender(<QueryClientProvider client={qc}><ProductDetail slug="alpha-jersey" source="live" mode="real" /></QueryClientProvider>);
    expect(screen.queryByDisplayValue("YUSUF")).toBeNull();
    expect(window.sessionStorage.getItem(personalizationDraftKey("user-1", "product-1", revision))).toBeNull();
    // STORE-06: an incomplete kit keeps the CTA tappable (aria-disabled) so it
    // can guide; it must still never add.
    expect(screen.getAllByTestId("pdp-primary-cta").every((button) =>
      button.getAttribute("aria-disabled") === "true" || (button as HTMLButtonElement).disabled)).toBe(true);
    screen.getAllByTestId("pdp-primary-cta").forEach((button) => fireEvent.click(button));
    expect(mocks.addVariant).not.toHaveBeenCalled();
  });

  it("preserves a print only through the explicit support-login return", () => {
    mocks.user = null;
    reconcilePersonalizationActor(null, undefined);
    const fixture = personalizedFixture();
    const view = renderPDP(fixture);
    fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
    fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "YUSUF" } });
    fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
    fireEvent.click(screen.getByRole("button", { name: "store.pdp.support.cta" }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/login", search: { redirect: "/product/alpha-jersey" } });
    expect(JSON.stringify(mocks.navigate.mock.calls)).not.toContain("YUSUF");
    reconcilePersonalizationActor("user-1", null);
    mocks.user = { id: "user-1" };
    mocks.actorRevision++;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    view.rerender(<QueryClientProvider client={qc}><ProductDetail slug="alpha-jersey" source="live" mode="real" /></QueryClientProvider>);
    expect(screen.getByLabelText("Printed name")).toHaveValue("YUSUF");
    expect(screen.getByLabelText("Player number")).toHaveValue("07");
    expect(window.sessionStorage.getItem("ilwir_kit_login_return:v1")).toBeNull();
    // A -> B -> A before React renders must not resurrect the in-memory print.
    reconcilePersonalizationActor("user-2", "user-1");
    reconcilePersonalizationActor("user-1", "user-2");
    mocks.actorRevision += 2;
    view.rerender(<QueryClientProvider client={qc}><ProductDetail slug="alpha-jersey" source="live" mode="real" /></QueryClientProvider>);
    expect(screen.queryByDisplayValue("YUSUF")).toBeNull();
  });

  it("blocks an unconfigured kit at both purchase controls", () => {
    const fixture = createProductFixture();
    Object.assign(fixture.product, { slug: "ilwir-obsidian-energy",
      customer_input_schema: { ...OBSIDIAN_INPUT_PRESET,
        revision: "11111111-1111-1111-1111-111111111111" } });
    renderPDP(fixture);
    const kit = screen.getByRole("region", { name: "Kit personalization" });
    expect(kit).toBeTruthy();
    const ctas = screen.getAllByTestId("pdp-primary-cta") as HTMLButtonElement[];
    // STORE-06: tappable, announced as unavailable, labelled with the reason.
    expect(ctas.every((button) => !button.disabled && button.getAttribute("aria-disabled") === "true")).toBe(true);
    expect(ctas.every((button) => button.textContent?.includes("Choose your printing"))).toBe(true);
    // The express "buy now" is hidden until the kit is complete.
    expect(screen.queryByText("store.pdp.buyNowExpress")).toBeNull();
    // Kit price is a neutral prompt, never a spinner, before an option is chosen.
    expect(within(kit).getByTestId("kit-price")).toHaveTextContent("Choose a printing option");
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    fireEvent.click(ctas[0]);
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: "auto", block: "center" });
    expect(document.activeElement).toBe(within(kit).getByRole("button", { name: "Standard" }));
    expect(mocks.addVariant).not.toHaveBeenCalled();
  });

  it("shows a retryable error instead of an endless price check when the kit quote fails", async () => {
    const fixture = createProductFixture();
    Object.assign(fixture.product, { slug: "ilwir-obsidian-energy",
      customer_input_schema: { ...OBSIDIAN_INPUT_PRESET,
        revision: "11111111-1111-1111-1111-111111111111" } });
    mocks.quoteResponder = () => { throw new Error("This product changed. Please reconfigure your kit."); };
    renderPDP(fixture);
    fireEvent.click(screen.getByRole("button", { name: "Number only" }));
    fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
    const kit = screen.getByRole("region", { name: "Kit personalization" });
    await waitFor(() => expect(within(kit).getByTestId("kit-price"))
      .toHaveTextContent("This product changed. Please reconfigure your kit."), { timeout: 4000 });
    expect(within(within(kit).getByTestId("kit-price")).getByRole("button", { name: "Retry" })).toBeTruthy();
    expect(within(kit).getByTestId("kit-price")).not.toHaveTextContent("Checking price");
  });

  it.each(["live", "preview"] as const)("submits the exact printed kit with a gift after a matching %s quote", async (source) => {
    const fixture = createProductFixture();
    Object.assign(fixture.product, { slug: "ilwir-obsidian-energy",
      customer_input_schema: { ...OBSIDIAN_INPUT_PRESET,
        revision: "11111111-1111-1111-1111-111111111111" } });
    mocks.quoteResponder = (request) => {
      const line = request.items[0];
      return { currency: "MYR", lines: [{ ...line, customization: line.customization
        ? { schema_version: 1, config_revision: line.customization.config_revision,
          values: line.customization.values, display: [], restock_policy: "blank_only_v1" }
        : null }, { variant_id: "gift-1", quantity: 1, gift_offer_id: "offer-1" }], merchandise_total_cents: 8900, base_subtotal_cents: 8900,
        product_discounts: [], order_discounts: [], shipping_discounts: [],
        grand_total_cents: 8900, applied_rule_ids: [], membership_snapshot: { tier: "free" } };
    };
    renderPDP(fixture, source);
    fireEvent.click(screen.getByRole("button", { name: "Name + number" }));
    fireEvent.change(screen.getByLabelText("Printed name"), { target: { value: "yusuf" } });
    fireEvent.change(screen.getByLabelText("Player number"), { target: { value: "07" } });
    await waitFor(() => expect((screen.getAllByTestId("pdp-primary-cta")[0] as HTMLButtonElement).disabled)
      .toBe(false), { timeout: 4000 });
    fireEvent.click(screen.getAllByTestId("pdp-primary-cta")[0]);
    await waitFor(() => expect(mocks.addVariant).toHaveBeenCalledWith(expect.objectContaining({
      customization: { config_revision: "11111111-1111-1111-1111-111111111111",
        values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" } },
    })));
  });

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
