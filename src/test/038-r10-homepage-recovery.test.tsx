import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({ catalog: vi.fn(), content: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store.functions", () => ({ listProducts: state.catalog, getProduct: vi.fn() }));
vi.mock("@/lib/store-public.functions", () => ({ getLiveStorefrontContent: state.content }));
vi.mock("@/lib/store-preview.functions", () => ({
  getPreviewStorefront: vi.fn(),
  getPreviewProduct: vi.fn(),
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
  MemberPrice: ({ priceCents }: { priceCents: number }) => <span>{priceCents}</span>,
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
import {
  fetchLiveStorefrontHome,
  type StorefrontHomePayload,
} from "@/components/store/useStorefrontData";
import { track } from "@/lib/analytics";
import { trackViewItemList } from "@/lib/commerce-events";

const product = {
  id: "03000000-0000-4000-8000-000000000301",
  slug: "public-jersey",
  title: "Public catalog jersey",
  product_kind: "physical",
  price_cents: 7900,
  status: "published",
  currency: "MYR",
  product_images: [{ url: "/store/jersey.png", position: 0 }],
  product_variants: [],
};
const sections = [
  {
    id: "03000000-0000-4000-8000-000000000302",
    kind: "hero_banner",
    sort: 1,
    payload: {
      theme_version: 1,
      headline: "Recovered authored hero",
      featured_product_id: product.id,
      image_url: "/store/authored.png",
      cta_label: "Explore",
      cta_url: "/store",
    },
  },
  {
    id: "03000000-0000-4000-8000-000000000303",
    kind: "rich_text",
    sort: 2,
    payload: {
      theme_version: 1,
      headline: "Store information",
      body: "Known released information",
    },
  },
];
const healthy = { sections, collections: [], section_products: [product] };
const clients: QueryClient[] = [];
function mount(initialHome?: StorefrontHomePayload) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <Storefront source="live" mode="real" initialHome={initialHome} />
    </QueryClientProvider>,
  );
}
function deferredContent() {
  let resolve!: (value: typeof healthy) => void;
  const promise = new Promise<typeof healthy>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  vi.clearAllMocks();
  state.catalog.mockReset().mockResolvedValue([product]);
  state.content.mockReset().mockResolvedValue(healthy);
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
});

describe("R10-HERO-01: real home query recovery", () => {
  it("retains the healthy grid on browser transport failure, retries, then restores the authored hero and success events", async () => {
    const recovery = deferredContent();
    state.content
      .mockRejectedValueOnce(new Error("private-database-detail"))
      .mockReturnValueOnce(recovery.promise);
    mount();
    const alert = await screen.findByRole("alert");
    expect(screen.getByTitle(product.title)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Recovered authored hero" })).toBeNull();
    expect(document.body.textContent).not.toContain("private-database-detail");
    expect(trackViewItemList).not.toHaveBeenCalled();
    expect(vi.mocked(track).mock.calls.map(([name]) => name)).not.toContain("storefront_loaded");

    fireEvent.click(within(alert).getByRole("button", { name: "Retry featured content" }));
    const retry = await screen.findByRole("button", { name: "Retrying featured content" });
    expect((retry as HTMLButtonElement).disabled).toBe(true);
    expect(state.catalog).toHaveBeenCalledTimes(2);
    expect(state.content).toHaveBeenCalledTimes(2);
    await act(async () => {
      recovery.resolve(healthy);
    });
    expect(await screen.findByRole("heading", { name: "Recovered authored hero" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByTitle(product.title)).toBeTruthy();
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith("storefront_loaded", {
        source: "live",
        mode: "real",
        count: 1,
      }),
    );
    expect(trackViewItemList).toHaveBeenCalledOnce();
  });

  it("preserves a serialized SSR reference failure and retries it immediately on mount", async () => {
    const recovery = deferredContent();
    state.content
      .mockResolvedValueOnce({
        sections,
        collections: [],
        section_products: [],
        content_error: { code: "homepage_unavailable", stage: "references" },
      })
      .mockReturnValueOnce(recovery.promise);
    // The route uses this exact shared read. Exercise its serialized seed in the actual hook.
    const seed = JSON.parse(
      JSON.stringify(await fetchLiveStorefrontHome()),
    ) as StorefrontHomePayload;
    expect(seed.contentError?.stage).toBe("references");
    mount(seed);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Known released information")).toBeTruthy();
    expect(screen.getByTitle(product.title)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Recovered authored hero" })).toBeNull();
    expect(screen.queryByRole("heading", { name: product.title })).toBeNull();
    await waitFor(() => expect(state.content).toHaveBeenCalledTimes(2));
    expect(trackViewItemList).not.toHaveBeenCalled();
    expect(vi.mocked(track).mock.calls.map(([name]) => name)).not.toContain("storefront_loaded");
    await act(async () => {
      recovery.resolve(healthy);
    });
    expect(await screen.findByRole("heading", { name: "Recovered authored hero" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(trackViewItemList).toHaveBeenCalledOnce());
  });
});
