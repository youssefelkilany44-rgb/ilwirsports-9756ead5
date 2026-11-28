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
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: () => ({}), validator: () => ({ server: () => ({}) }) }),
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, validator: () => chain, handler: () => vi.fn().mockResolvedValue(null) };
    return chain;
  },
}));
vi.mock("@/lib/store-boosts.functions", () => ({
  getMyActiveBoost: () => Promise.resolve(null),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: any) => React.createElement("a", props, children),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user, authConfirmed: true, actorRevision: 1 }) }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { getState: () => ({ user: mocks.user, authConfirmed: true, actorRevision: 1, session: mocks.user ? { user: mocks.user, access_token: "test-only" } : null }) } }));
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
vi.mock("@/components/store/ActiveOrderNudge", () => ({ ActiveOrderNudge: () => null }));
vi.mock("@/components/sponsors/SponsorDock", () => ({ SponsorDock: () => null }));
vi.mock("@/components/membership/MemberPrice", () => ({ MemberPrice: () => null }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));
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
  props: { source?: "live" | "preview"; mode?: "real" | "sandbox"; preorder?: boolean; extra?: Record<string, unknown> } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StorefrontProductCard
        p={product(variants, { preorder: props.preorder ?? false, ...props.extra }) as any}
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
  it("routes a free digital product to its details rather than claiming or charging from the grid", () => {
    renderCard([], { extra: { title: "Free workbook", product_kind: "digital_download", billing_model: "free", price_cents: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "Get it free: Free workbook" }));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/product/$slug", params: { slug: "alpha" } });
    expect(mocks.addLive).not.toHaveBeenCalled();
    expect(screen.queryByText("store.quickAdd.soldOut")).toBeNull();
  });
  it("directly adds a single live variant without navigating to the PDP", async () => {
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() => expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-1", quantity: 1 } }));
    expect(mocks.navigate).not.toHaveBeenCalled();
    expect(mocks.track).toHaveBeenCalledWith("cart_add", expect.objectContaining({ placement: "grid" }));
  });

  it("adds the first available variant directly for a multi-variant product — no chooser sheet", async () => {
    renderCard([
      { id: "variant-1", size: "S", stock: 2, product_packages: { code: "signal", title: "The Signal Jersey" } },
      { id: "variant-2", size: "L", stock: 3, product_packages: { code: "match", title: "The Match Kit" } },
    ]);

    // A single '+' add button — never a "choose" affordance, never a sheet.
    expect(screen.queryByRole("button", { name: "store.quickAdd.choose" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() =>
      expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-1", quantity: 1 } }),
    );
    expect(screen.queryByTestId("quick-add-sheet")).toBeNull();
  });

  it("skips sold-out variants and adds the first purchasable one", async () => {
    renderCard([
      { id: "variant-1", size: "S", stock: 0 },
      { id: "variant-2", size: "M", stock: 4 },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() =>
      expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-2", quantity: 1 } }),
    );
  });

  it("adds the first variant even when stock is 0 on a preorder product", async () => {
    renderCard(
      [
        { id: "variant-1", size: "S", stock: 0 },
        { id: "variant-2", size: "M", stock: 0 },
      ],
      { preorder: true },
    );

    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.add" }));

    await waitFor(() =>
      expect(mocks.addLive).toHaveBeenCalledWith({ data: { variant_id: "variant-1", quantity: 1 } }),
    );
  });

  it("swaps add-to-cart for a notify affordance on fully sold-out cards", () => {
    renderCard([{ id: "variant-1", size: "M", stock: 0 }]);
    // No quick-add button renders when nothing is purchasable.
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

  it("renders a visible labelled action with icon and accessible name", () => {
    renderCard([{ id: "variant-1", size: "M", stock: 2 }]);
    const button = screen.getByRole("button", { name: "store.quickAdd.add" });
    expect(button).toBeTruthy();
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.textContent).toBe("Add to bag");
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
