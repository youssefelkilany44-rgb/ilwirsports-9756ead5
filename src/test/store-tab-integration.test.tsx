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
