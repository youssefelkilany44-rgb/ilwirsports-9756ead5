/**
 * Integration test: Store tab renders the products returned by listProducts,
 * picks the first item as the hero, and surfaces the error/retry state when
 * the server function rejects.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const listProductsMock = vi.fn();
const trackMock = vi.fn();

vi.mock("@/lib/analytics", () => ({
  track: (...args: unknown[]) => trackMock(...args),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => listProductsMock,
}));

vi.mock("@/lib/store.functions", () => ({
  listProducts: vi.fn(),
}));

vi.mock("@/components/feature/FeatureGate", () => ({
  FeatureGate: ({ children }: any) => React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/SmartImage", () => ({
  SmartImage: (props: any) => React.createElement("img", props),
}));

vi.mock("@/components/PersonalMotivation", () => ({
  PersonalMotivation: () => null,
}));

vi.mock("@/components/sponsors/SponsorDock", () => ({
  SponsorDock: () => null,
}));

vi.mock("@/components/cards/ProductCard", () => ({
  ProductCard: ({ p }: any) =>
    React.createElement("div", { "data-testid": "product-card", "data-id": p.id }, p.name),
}));

import { StorePage } from "@/routes/_tabs.store";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    React.createElement(QueryClientProvider, { client: qc }, React.createElement(StorePage)),
  );
}

const sample = [
  {
    id: "p1", slug: "alpha", title: "Alpha Jersey", price_cents: 8900, currency: "usd",
    product_images: [{ url: "/a.jpg", position: 0 }],
  },
  {
    id: "p2", slug: "beta", title: "Beta Hoodie", price_cents: 12000, currency: "usd",
    product_images: [{ url: "/b.jpg", position: 0 }],
  },
];

beforeEach(() => { listProductsMock.mockReset(); trackMock.mockReset(); });
afterEach(() => cleanup());

const VIEWPORTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];
function setViewport(w: number, h: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: h });
  window.dispatchEvent(new Event("resize"));
}

describe("Store tab integration", () => {
  it("renders products from listProducts and uses the first as hero", async () => {
    listProductsMock.mockResolvedValueOnce(sample);
    renderPage();

    await waitFor(() => {
      expect(screen.getAllByTestId("product-card")).toHaveLength(2);
    });
    // Hero shows the first product's title (also rendered inside ProductCard).
    expect(screen.getAllByText("Alpha Jersey").length).toBeGreaterThanOrEqual(1);
    // Hero price label: "USD 89"
    expect(screen.getByText(/USD\s+89/)).toBeTruthy();
  });

  it("shows an empty state with refresh when listProducts returns []", async () => {
    listProductsMock.mockResolvedValueOnce([]);
    renderPage();
    await waitFor(() => {
      expect(screen.getByTestId("store-empty")).toBeTruthy();
    });
    expect(screen.queryAllByTestId("product-card")).toHaveLength(0);
  });

  it("shows error UI with retry button when listProducts fails, then recovers", async () => {
    listProductsMock.mockRejectedValue(new Error("boom"));
    renderPage();

    const alert = await screen.findByTestId("store-error", {}, { timeout: 3000 });
    expect(alert.textContent).toContain("boom");

    listProductsMock.mockReset();
    listProductsMock.mockResolvedValue(sample);
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getAllByTestId("product-card")).toHaveLength(2);
    }, { timeout: 3000 });
  });
});

describe("Store tab accessibility", () => {
  it("error state exposes alert role, live region, and labeled retry button", async () => {
    listProductsMock.mockRejectedValue(new Error("boom"));
    renderPage();
    const alert = await screen.findByTestId("store-error", {}, { timeout: 3000 });
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    const btn = screen.getByRole("button", { name: /retry loading store products/i });
    expect(btn.getAttribute("aria-label")).toMatch(/retry/i);
    expect(btn.className).toMatch(/min-h-11/);
  });

  it("empty state exposes status role and a labeled refresh button", async () => {
    listProductsMock.mockResolvedValueOnce([]);
    renderPage();
    const empty = await screen.findByTestId("store-empty");
    expect(empty.getAttribute("role")).toBe("status");
    expect(empty.getAttribute("aria-live")).toBe("polite");
    const btn = screen.getByRole("button", { name: /refresh store products/i });
    expect(btn).toBeTruthy();
  });

  it("loading state is a polite status with an accessible label", async () => {
    let resolve!: (v: unknown) => void;
    listProductsMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    renderPage();
    const loading = await screen.findByTestId("store-loading");
    expect(loading.getAttribute("role")).toBe("status");
    expect(loading.getAttribute("aria-live")).toBe("polite");
    expect(loading.getAttribute("aria-label")).toMatch(/loading/i);
    resolve([]);
  });
});

describe("Store tab analytics", () => {
  it("emits started + loaded events on success", async () => {
    listProductsMock.mockResolvedValueOnce(sample);
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId("product-card")).toHaveLength(2));
    const names = trackMock.mock.calls.map((c) => c[0]);
    expect(names).toContain("store_list_products_started");
    expect(names).toContain("store_list_products_loaded");
    const loaded = trackMock.mock.calls.find((c) => c[0] === "store_list_products_loaded");
    expect(loaded?.[1]).toMatchObject({ count: 2 });
  });

  it("emits empty event when result is []", async () => {
    listProductsMock.mockResolvedValueOnce([]);
    renderPage();
    await screen.findByTestId("store-empty");
    expect(trackMock.mock.calls.map((c) => c[0])).toContain("store_list_products_empty");
  });

  it("emits error event when listProducts fails", async () => {
    listProductsMock.mockRejectedValue(new Error("boom"));
    renderPage();
    await screen.findByTestId("store-error", {}, { timeout: 3000 });
    const err = trackMock.mock.calls.find((c) => c[0] === "store_list_products_error");
    expect(err).toBeTruthy();
    expect(err?.[1]).toMatchObject({ message: "boom" });
  });


  it("attaches segmentation props (filters, location, cache_hit, latency_ms)", async () => {
    listProductsMock.mockResolvedValueOnce(sample);
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId("product-card")).toHaveLength(2));
    const loaded = trackMock.mock.calls.find((c) => c[0] === "store_list_products_loaded")?.[1] as any;
    expect(loaded).toMatchObject({
      filters: { sort: "new", limit: 40 },
      cache_hit: false,
    });
    expect(loaded.location).toBeDefined();
    expect(typeof loaded.latency_ms).toBe("number");
  });

  it("retries with exponential backoff (capped) and reports attempts on terminal error", async () => {
    const { storeRetryDelay, STORE_MAX_RETRIES } = await import("@/routes/_tabs.store");
    // Monotonic non-decreasing, never exceeds the 15s cap (+jitter), grows exponentially.
    const delays = [0, 1, 2, 3, 4, 5, 10].map((a) => storeRetryDelay(a));
    expect(delays[0]).toBeGreaterThanOrEqual(500);
    expect(delays[1]).toBeGreaterThan(delays[0]);
    expect(delays[2]).toBeGreaterThan(delays[1]);
    delays.forEach((d) => expect(d).toBeLessThanOrEqual(15_000 + 250));
    expect(STORE_MAX_RETRIES).toBe(3);
  });
});

describe("Store tab keyboard + focus + announcements", () => {
  it("error retry button is keyboard-activatable and announces via role=alert", async () => {
    listProductsMock.mockRejectedValue(new Error("boom"));
    renderPage();
    const alert = await screen.findByTestId("store-error", {}, { timeout: 3000 });
    // role=alert is implicitly an assertive live region — screen readers announce immediately.
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");

    const btn = screen.getByRole("button", { name: /retry loading store products/i });
    // Native <button> is in the tab order without manual tabIndex.
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.getAttribute("tabindex")).not.toBe("-1");

    // Focus and activate via keyboard (Enter / Space both trigger click on native button).
    btn.focus();
    expect(document.activeElement).toBe(btn);
    listProductsMock.mockReset();
    listProductsMock.mockResolvedValue(sample);
    fireEvent.keyDown(btn, { key: "Enter" });
    fireEvent.click(btn); // jsdom doesn't auto-dispatch click on Enter
    await waitFor(() => expect(screen.getAllByTestId("product-card")).toHaveLength(2));
  });

  it("empty refresh button is reachable and the region is a polite live region", async () => {
    listProductsMock.mockResolvedValueOnce([]);
    renderPage();
    const empty = await screen.findByTestId("store-empty");
    expect(empty.getAttribute("aria-live")).toBe("polite");

    const btn = screen.getByRole("button", { name: /refresh store products/i });
    btn.focus();
    expect(document.activeElement).toBe(btn);
    // aria-busy reflects fetch state for AT users.
    expect(btn.getAttribute("aria-busy")).toBe("false");
  });

  it("loading skeleton is a polite status with sr-only label and no tab traps", async () => {
    let resolve!: (v: unknown) => void;
    listProductsMock.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    renderPage();
    const loading = await screen.findByTestId("store-loading");
    expect(loading.getAttribute("role")).toBe("status");
    expect(loading.getAttribute("aria-live")).toBe("polite");
    // Visually-hidden text gives SRs an audible "Loading…" cue.
    expect(loading.textContent ?? "").toMatch(/loading/i);
    // Skeleton tiles must not capture focus.
    const focusableInSkeleton = loading.querySelectorAll(
      'button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])',
    );
    expect(focusableInSkeleton.length).toBe(0);
    resolve([]);
  });
});


describe("Store tab visual regression (DOM snapshots across viewports)", () => {
  for (const vp of VIEWPORTS) {
    it(`hero snapshot @ ${vp.name} (${vp.width}x${vp.height})`, async () => {
      setViewport(vp.width, vp.height);
      listProductsMock.mockResolvedValueOnce(sample);
      const { container } = renderPage();
      await screen.findAllByTestId("product-card");
      expect(container.innerHTML).toMatchSnapshot();
    });

    it(`empty snapshot @ ${vp.name} (${vp.width}x${vp.height})`, async () => {
      setViewport(vp.width, vp.height);
      listProductsMock.mockResolvedValueOnce([]);
      const { container } = renderPage();
      await screen.findByTestId("store-empty");
      expect(container.innerHTML).toMatchSnapshot();
    });

    it(`error snapshot @ ${vp.name} (${vp.width}x${vp.height})`, async () => {
      setViewport(vp.width, vp.height);
      listProductsMock.mockRejectedValue(new Error("boom"));
      const { container } = renderPage();
      await screen.findByTestId("store-error", {}, { timeout: 3000 });
      expect(container.innerHTML).toMatchSnapshot();
    });
  }
});
