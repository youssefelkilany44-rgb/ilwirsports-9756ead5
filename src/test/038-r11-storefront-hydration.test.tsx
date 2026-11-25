import React, { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const state = vi.hoisted(() => ({
  home: {} as Record<string, unknown>,
  refetch: vi.fn(),
  fetching: false,
  reduced: false,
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
  useMotionPreference: () => ({ reduced: state.reduced }),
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

const product = {
  id: "03000000-0000-4000-8000-000000000401",
  slug: "hydration-jersey",
  title: "Hydration fixture jersey",
  product_kind: "physical",
  price_cents: 7900,
  currency: "MYR",
  status: "published",
  preorder: false,
  product_images: [{ url: "/store/jersey.png", position: 0 }],
  product_variants: [],
};
const section = {
  id: "03000000-0000-4000-8000-000000000402",
  kind: "hero_banner",
  featured_product_id: product.id,
  headline: "Released hydration fixture",
  image_url: "/store/authored.png",
  cta_label: "Explore",
  cta_href: "/store",
};
const roots: Root[] = [];
const clients: QueryClient[] = [];
const containers: HTMLDivElement[] = [];
const observers = new Set<ControlledIntersectionObserver>();
class ControlledIntersectionObserver {
  readonly targets = new Set<Element>();
  constructor(readonly callback: IntersectionObserverCallback) {
    observers.add(this);
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
    observers.delete(this);
  }
  takeRecords() {
    return [];
  }
  enter() {
    const entries = [...this.targets].map(
      (target) =>
        ({
          target,
          isIntersecting: true,
          intersectionRatio: 1,
          boundingClientRect: target.getBoundingClientRect(),
          intersectionRect: target.getBoundingClientRect(),
          rootBounds: null,
          time: performance.now(),
        }) as IntersectionObserverEntry,
    );
    this.callback(entries, this as unknown as IntersectionObserver);
  }
}
const hydrationPattern = /hydration|hydrated|server rendered HTML|did not match/i;
function client() {
  const instance = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(instance);
  return instance;
}
function tree(queryClient: QueryClient) {
  return (
    <QueryClientProvider client={queryClient}>
      <Storefront source="live" mode="real" />
    </QueryClientProvider>
  );
}
function wrappers(container: Element) {
  return [...container.querySelectorAll<HTMLElement>("[data-ilwir-store-reveal]")];
}
function containerFor(html: string) {
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  containers.push(container);
  return container;
}
async function hydrateStore(reduced: boolean) {
  state.reduced = false;
  const html = renderToString(tree(client()));
  const container = containerFor(html);
  const before = wrappers(container);
  const initialStyles = before.map((element) => element.getAttribute("style"));
  const heading = container.querySelector("h2");
  const productNodes = [...container.querySelectorAll("[data-testid=store-card-artwork]")];
  state.reduced = reduced;
  const queryClient = client();
  const firstClient = document.createElement("div");
  firstClient.innerHTML = renderToString(tree(queryClient));
  const recoverable: Error[] = [];
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  let root!: Root;
  await act(async () => {
    root = hydrateRoot(container, tree(queryClient), {
      onRecoverableError: (error) => recoverable.push(error as Error),
    });
  });
  roots.push(root);
  const mismatch = consoleError.mock.calls
    .map((args) => args.map(String).join(" "))
    .filter((message) => hydrationPattern.test(message));
  consoleError.mockRestore();
  if (recoverable.length || mismatch.length) {
    console.log(
      "R11 storefront hydration captured",
      JSON.stringify({
        reduced,
        recoverable: recoverable.map((error) => error.message),
        mismatch,
      }),
    );
  }
  return {
    html,
    container,
    before,
    initialStyles,
    heading,
    productNodes,
    firstClient,
    recoverable,
    mismatch,
    root,
    queryClient,
  };
}
function expectStable(r: Awaited<ReturnType<typeof hydrateStore>>) {
  expect(r.html).toContain("Released hydration fixture");
  expect(r.before.length).toBeGreaterThan(3);
  expect(r.recoverable).toEqual([]);
  expect(r.mismatch).toEqual([]);
  expect(wrappers(r.firstClient).map((element) => element.getAttribute("style"))).toEqual(
    r.initialStyles,
  );
  const after = wrappers(r.container);
  expect(after).toHaveLength(r.before.length);
  after.forEach((element, index) => expect(element).toBe(r.before[index]));
  expect(r.container.querySelector("h2")).toBe(r.heading);
  [...r.container.querySelectorAll("[data-testid=store-card-artwork]")].forEach((element, index) =>
    expect(element).toBe(r.productNodes[index]),
  );
}
async function expectImmediatelyVisible(container: Element) {
  // No IntersectionObserver entry is delivered. Reduced-motion users must not
  // wait for the viewport animation or product-card stagger to see SSR content.
  await waitFor(
    () => {
      const reveal = wrappers(container);
      expect(reveal.length).toBeGreaterThan(3);
      for (const element of reveal) {
        expect(element.style.opacity).toBe("1");
        expect(element.style.transform).toMatch(/^(none|translateY\(0(px)?\))$/);
      }
    },
    { timeout: 150, interval: 10 },
  );
}
beforeEach(() => {
  state.reduced = false;
  state.fetching = false;
  state.home = {
    products: [
      product,
      { ...product, id: "fixture-2", slug: "fixture-2" },
      { ...product, id: "fixture-3", slug: "fixture-3" },
    ],
    collections: [],
    sections: [section],
  };
  vi.stubGlobal("IntersectionObserver", ControlledIntersectionObserver);
});
afterEach(async () => {
  await act(async () => {
    for (const root of roots.splice(0)) root.unmount();
  });
  for (const queryClient of clients.splice(0)) queryClient.clear();
  for (const container of containers.splice(0)) container.remove();
  observers.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("R11 storefront SSR hydration with reduced motion", () => {
  it("retains actual storefront SSR nodes and initial styles when reduced motion is known before hydration", async () => {
    const r = await hydrateStore(true);
    expectStable(r);
  });
  it("shows reduced-motion content immediately without viewport entry or stagger", async () => {
    const r = await hydrateStore(true);
    expectStable(r);
    await expectImmediatelyVisible(r.container);
  });
  it("preserves the normal viewport reveal and its existing SSR nodes", async () => {
    const r = await hydrateStore(false);
    expectStable(r);
    expect(r.before.every((element) => element.style.opacity === "0")).toBe(true);
    await act(async () => {
      for (const observer of [...observers]) observer.enter();
    });
    await waitFor(
      () => {
        expect(wrappers(r.container).every((element) => element.style.opacity === "1")).toBe(true);
      },
      { timeout: 1800, interval: 20 },
    );
  });
  it("retains product nodes when a mounted user switches to reduced motion", async () => {
    const r = await hydrateStore(false);
    expectStable(r);
    state.reduced = true;
    await act(async () => {
      r.root.render(tree(r.queryClient));
    });
    const after = wrappers(r.container);
    expect(after).toHaveLength(r.before.length);
    after.forEach((element, index) => expect(element).toBe(r.before[index]));
    await expectImmediatelyVisible(r.container);
  });
  it("detects and records a deliberate server/client element mismatch", async () => {
    const container = containerFor(
      renderToString(
        <div>
          <section>Control</section>
        </div>,
      ),
    );
    const original = container.firstElementChild;
    const recoverable: unknown[] = [];
    await act(async () => {
      roots.push(
        hydrateRoot(container, <section>Control</section>, {
          onRecoverableError: (error) => recoverable.push(error),
        }),
      );
    });
    expect(recoverable).toHaveLength(1);
    expect(String(recoverable[0])).toMatch(hydrationPattern);
    expect(container.firstElementChild).not.toBe(original);
  });
});
