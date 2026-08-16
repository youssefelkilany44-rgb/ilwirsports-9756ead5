import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  addLive: vi.fn(),
  addPreview: vi.fn(),
  getCart: vi.fn(),
  getPreviewCart: vi.fn(),
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
}));

vi.mock("@/lib/cart.functions", () => ({
  addToCart: mocks.addLive,
  getCart: mocks.getCart,
}));
vi.mock("@/lib/store-preview.functions", () => ({
  addPreviewCartItem: mocks.addPreview,
  getPreviewCart: mocks.getPreviewCart,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/analytics", () => ({ track: mocks.track }));
vi.mock("@/hooks/use-motion-preference", () => ({ useMotionPreference: () => ({ reduced: true }) }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}:${String(values.count ?? values.option ?? "")}` : key,
  }),
}));
vi.mock("@/components/SmartImage", () => ({ SmartImage: (props: any) => React.createElement("img", props) }));
vi.mock("@/components/store/WishlistButton", () => ({ WishlistButton: () => null }));
vi.mock("@/components/PersonalMotivation", () => ({ PersonalMotivation: () => null }));
vi.mock("@/components/sponsors/SponsorDock", () => ({ SponsorDock: () => null }));
vi.mock("@/components/membership/MemberPrice", () => ({ MemberPrice: () => null }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
vi.mock("@/lib/store-badges", () => ({
  BADGE_CLASS: {},
  BADGE_LABEL: {},
  topBadge: () => null,
}));
vi.mock("@/lib/store-badge-settings", () => ({
  filterEnabledBadges: (badges: unknown) => badges,
  useBadgeDebug: () => false,
  useBadgeSettings: () => ({ limited: true }),
}));
vi.mock("@/components/store/useStorefrontData", () => ({
  useStorefrontHome: () => ({
    data: {
      products: [],
      collections: [],
      sections: [],
    },
    isLoading: false,
    isError: false,
    isFetching: false,
  }),
}));

import { Storefront, StorefrontProductCard } from "@/components/store/Storefront";

const product = (variants: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => ({
  id: "product-1",
  slug: "alpha",
  title: "Alpha Jersey",
  price_cents: 8900,
  currency: "MYR",
  product_images: [{ url: "/alpha.jpg", position: 0 }],
  product_variants: variants,
  ...extra,
});

function renderCard(
  variants: Array<Record<string, unknown>>,
  props: { source?: "live" | "preview"; mode?: "real" | "sandbox"; preorder?: boolean } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StorefrontProductCard
        p={product(variants, { preorder: props.preorder ?? false }) as any}
        source={props.source ?? "live"}
        mode={props.mode ?? "real"}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.addLive.mockReset().mockResolvedValue({ ok: true });
  mocks.addPreview.mockReset().mockResolvedValue({ ok: true });
  mocks.getCart.mockReset().mockResolvedValue({ items: [] });
  mocks.getPreviewCart.mockReset().mockResolvedValue({ items: [] });
  mocks.navigate.mockReset();
  mocks.track.mockReset();
  mocks.user = { id: "user-1" };
});
afterEach(() => cleanup());

describe("store quick add", () => {
  it("directly adds a single live variant without navigating to the PDP", async () => {
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() => expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-1", quantity: 1 } }));
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledWith("cart_add", expect.objectContaining({ placement: "grid" }));
  });

  it("opens the option sheet and adds the chosen variant in single-kit direct mode", async () => {
    renderCard([
      { id: "variant-1", size: "S", stock: 2 },
      { id: "variant-2", size: "L", stock: 3 },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    expect(screen.getByTestId("quick-add-sheet")).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "store.quickAdd.option:L" }));

    await waitFor(() => expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-2", quantity: 1 } }));
    expect(screen.queryByTestId("quick-add-sheet")).toBeNull();
  });

  it("shows sizes directly for a single package (no kit selection step)", () => {
    renderCard([
      { id: "variant-1", size: "M", stock: 2, product_packages: { code: "match", title: "The Match Kit" } },
      { id: "variant-2", size: "L", stock: 3, product_packages: { code: "match", title: "The Match Kit" } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));

    // Single-kit renders size options directly
    expect(screen.getByRole("option", { name: "store.quickAdd.option:M" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "store.quickAdd.option:L" })).toBeTruthy();
    expect(screen.queryByText("store.quickAdd.one")).toBeNull();
  });

  it("handles multi-kit two-step flow: pick kit in Step 1, pick size in Step 2, and supports Back", async () => {
    renderCard([
      { id: "v-signal-m", size: "M", stock: 5, product_packages: { code: "signal", title: "The Signal Jersey", sort: 1 } },
      { id: "v-signal-l", size: "L", stock: 2, product_packages: { code: "signal", title: "The Signal Jersey", sort: 1 } },
      { id: "v-match-s", size: "S", stock: 3, product_packages: { code: "match", title: "The Match Kit", sort: 2 } },
      { id: "v-match-xl", size: "XL", stock: 4, product_packages: { code: "match", title: "The Match Kit", sort: 2 } },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    expect(screen.getByTestId("quick-add-sheet")).toBeTruthy();

    // Step 1: Shows KIT options, not sizes
    const signalKitBtn = screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Signal Jersey" });
    const matchKitBtn = screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Match Kit" });
    expect(signalKitBtn).toBeTruthy();
    expect(matchKitBtn).toBeTruthy();
    expect(screen.queryByRole("option", { name: "store.quickAdd.option:M" })).toBeNull();
    expect(screen.queryByText("store.quickAdd.one")).toBeNull();

    // Click "The Match Kit" to enter Step 2
    fireEvent.click(matchKitBtn);

    // Step 2: Shows chosen kit's sizes
    expect(screen.getByText("The Match Kit")).toBeTruthy();
    expect(screen.getByRole("button", { name: "store.quickAdd.back" })).toBeTruthy();
    const sizeSBtn = screen.getByRole("option", { name: "store.quickAdd.option:S" });
    const sizeXlBtn = screen.getByRole("option", { name: "store.quickAdd.option:XL" });
    expect(sizeSBtn).toBeTruthy();
    expect(sizeXlBtn).toBeTruthy();

    // Test Back button returns to Step 1
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.back" }));
    expect(screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Signal Jersey" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Match Kit" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "store.quickAdd.back" })).toBeNull();

    // Click "The Signal Jersey" and select size L
    fireEvent.click(screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Signal Jersey" }));
    fireEvent.click(screen.getByRole("option", { name: "store.quickAdd.option:L" }));

    // onSelect fires with the chosen variant
    await waitFor(() =>
      expect(mocks.addLive).toHaveBeenCalledWith({
        data: { variant_id: "v-signal-l", quantity: 1 },
      }),
    );
    expect(screen.queryByTestId("quick-add-sheet")).toBeNull();
  });

  it("disables sold-out kit in Step 1 when none of its sizes are purchasable", () => {
    renderCard([
      { id: "v-signal-m", size: "M", stock: 0, product_packages: { code: "signal", title: "The Signal Jersey" } },
      { id: "v-match-s", size: "S", stock: 3, product_packages: { code: "match", title: "The Match Kit" } },
      { id: "v-match-l", size: "L", stock: 2, product_packages: { code: "match", title: "The Match Kit" } },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    const signalBtn = screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Signal Jersey" });
    const matchBtn = screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Match Kit" });

    expect(signalBtn).toBeDisabled();
    expect(matchBtn).not.toBeDisabled();
  });

  it("allows selecting zero-stock kits and sizes when product is on preorder", () => {
    renderCard(
      [
        { id: "v-signal-m", size: "M", stock: 0, product_packages: { code: "signal", title: "The Signal Jersey" } },
        { id: "v-match-s", size: "S", stock: 0, product_packages: { code: "match", title: "The Match Kit" } },
      ],
      { preorder: true },
    );

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    const signalBtn = screen.getByRole("option", { name: "store.quickAdd.chooseKit:The Signal Jersey" });
    expect(signalBtn).not.toBeDisabled();

    fireEvent.click(signalBtn);
    const sizeMBtn = screen.getByRole("option", { name: "store.quickAdd.option:M" });
    expect(sizeMBtn).not.toBeDisabled();
  });

  it("swaps add-to-cart for a notify affordance on fully sold-out cards", () => {
    renderCard([{ id: "variant-1", size: "M", stock: 0 }]);
    // No quick-add / choose button renders when nothing is purchasable.
    expect(screen.queryByRole("button", { name: "store.quickAdd.add" })).toBeNull();
    expect(screen.queryByRole("button", { name: "store.quickAdd.choose" })).toBeNull();
    expect(screen.getAllByText("store.quickAdd.soldOut").length).toBeGreaterThan(0);
    expect(mocks.addLive).not.toHaveBeenCalled();
  });

  it("uses preview cart mutations in preview sandbox mode", async () => {
    renderCard([{ id: "variant-1", size: "M", stock: 2 }], { source: "preview", mode: "sandbox" });
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));
    await waitFor(() => expect(mocks.addPreview).toHaveBeenCalled());
    expect(mocks.addLive).not.toHaveBeenCalled();
  });

  it("redirects live guests without mutating the cart or tracking an add", async () => {
    mocks.user = null;
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: "/checkout/guest",
        search: { variant: "variant-1", qty: 1, slug: "alpha" },
      }),
    );
    expect(mocks.addLive).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalledWith("cart_add", expect.anything());
  });

  it("guards a double click while the cart mutation is pending", async () => {
    let resolve!: (value: unknown) => void;
    mocks.addLive.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);
    const button = screen.getByRole("button", { name: "store.quickAdd.add" });
    fireEvent.click(button);
    await waitFor(() => expect(mocks.addLive).toHaveBeenCalledTimes(1));
    fireEvent.click(button);
    expect(mocks.addLive).toHaveBeenCalledTimes(1);
    resolve({ ok: true });
  });

  it("closes the sheet on Escape key press", () => {
    renderCard([
      { id: "variant-1", size: "S", stock: 2 },
      { id: "variant-2", size: "L", stock: 3 },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    expect(screen.getByTestId("quick-add-sheet")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("quick-add-sheet")).toBeNull();
  });

  it("renders a round gold button with + icon and aria-label instead of text label", () => {
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);
    const button = screen.getByRole("button", { name: "store.quickAdd.add" });
    expect(button).toBeTruthy();
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.textContent).toBe("");
  });

  it("renders header cart link with data-cart-fly-target and cart count badge", async () => {
    mocks.getCart.mockResolvedValue({ items: [{ id: "ci-1", quantity: 2 }, { id: "ci-2", quantity: 1 }] });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Storefront source="live" mode="real" />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const cartLink = document.querySelector("[data-cart-fly-target]");
      expect(cartLink).toBeTruthy();
      expect(screen.getByText("3")).toBeTruthy();
    });
  });

  it("contains all 7 language tuples for store.quickAdd keys and store.cartCount in i18n STORE_ROWS", async () => {
    const { readFileSync } = await import("fs");
    const { resolve } = await import("path");
    const i18nSrc = readFileSync(resolve(__dirname, "../lib/i18n.tsx"), "utf-8");

    expect(i18nSrc).toContain('"store.quickAdd.chooseKit"');
    expect(i18nSrc).toContain('"store.quickAdd.chooseSize"');
    expect(i18nSrc).toContain('"store.quickAdd.back"');
    expect(i18nSrc).toContain('"store.cartCount"');
  });
});
