import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  addLive: vi.fn(),
  addPreview: vi.fn(),
  navigate: vi.fn(),
  track: vi.fn(),
  user: { id: "user-1" } as { id: string } | null,
}));

vi.mock("@/lib/cart.functions", () => ({ addToCart: mocks.addLive }));
vi.mock("@/lib/store-preview.functions", () => ({ addPreviewCartItem: mocks.addPreview }));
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
      values ? `${key}:${String(values.option ?? "")}` : key,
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
vi.mock("@/components/store/useStorefrontData", () => ({ useStorefrontHome: () => ({}) }));

import { StorefrontProductCard } from "@/components/store/Storefront";

const product = (variants: Array<Record<string, unknown>>) => ({
  id: "product-1",
  slug: "alpha",
  title: "Alpha Jersey",
  price_cents: 8900,
  currency: "MYR",
  product_images: [{ url: "/alpha.jpg", position: 0 }],
  product_variants: variants,
});

function renderCard(
  variants: Array<Record<string, unknown>>,
  props: { source?: "live" | "preview"; mode?: "real" | "sandbox" } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StorefrontProductCard
        p={product(variants) as any}
        source={props.source ?? "live"}
        mode={props.mode ?? "real"}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.addLive.mockReset().mockResolvedValue({ ok: true });
  mocks.addPreview.mockReset().mockResolvedValue({ ok: true });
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

  it("opens the option sheet and adds the chosen variant", async () => {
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

  it("labels options by package and size, never the 'One' fallback, when variant data is present", () => {
    renderCard([
      { id: "variant-1", size: "M", stock: 2, product_packages: { title: "Match Kit" } },
      { id: "variant-2", size: "L", stock: 3, product_packages: { title: "Match Kit" } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "store.quickAdd.choose" }));
    // Regression guard: the storefront query must project size + package so the
    // option renders real text, not the empty-data fallback t("store.quickAdd.one").
    expect(screen.getByText("Match Kit · M")).toBeTruthy();
    expect(screen.getByText("Match Kit · L")).toBeTruthy();
    expect(screen.queryByText("store.quickAdd.one")).toBeNull();
  });

  it("swaps add-to-cart for a notify affordance on sold-out cards", () => {
    renderCard([{ id: "variant-1", size: "M", stock: 0 }]);
    // No quick-add / choose button renders when nothing is purchasable.
    expect(screen.queryByRole("button", { name: "store.quickAdd.add" })).toBeNull();
    expect(screen.queryByRole("button", { name: "store.quickAdd.choose" })).toBeNull();
    // The sold-out status label is surfaced (chip reuses the soldOut key); the
    // notify action is the wishlist pill (mocked out here). No cart mutation.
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

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/checkout/guest",
      search: { variant: "variant-1", qty: 1, slug: "alpha" },
    }));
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
});
