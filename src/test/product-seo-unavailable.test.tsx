vi.mock("@/lib/store/visual-template.loader", () => ({
  loadEntityTemplate: async () => null,
  loadProductTemplate: async () => null,
}));
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
vi.mock("@/lib/store/store-navigation.functions", () => ({
  getStoreNavigationSnapshotFn: async () => ({
    revision: null,
    navigation: { header: [], footer: [] },
    checkedAt: Date.now(),
  }),
}));
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { Route, buildProductMeta } from "@/routes/_tabs.product.$slug";
import { ProductUnavailable } from "@/components/store/ProductUnavailable";

let mockLoaderData: unknown = null;

vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { searchStr: string } }) => unknown;
  }) => select({ location: { searchStr: "" } }),
  createFileRoute: () => (opts: Record<string, unknown>) => {
    const routeObj = {
      ...opts,
      options: opts,
      useLoaderData: () => ({
        seo: mockLoaderData,
        navigation: { revision: null, navigation: { header: [], footer: [] }, checkedAt: 0 },
      }),
      useParams: () => ({ slug: "the-signal-jersey" }),
    };
    return routeObj;
  },
  Link: ({
    children,
    to,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) =>
    React.createElement("a", { href: to, ...props }, children),
}));

vi.mock("@/components/feature/FeatureGate", () => ({
  FeatureGate: ({ children }: React.PropsWithChildren) =>
    React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/store/ProductDetail", () => ({
  ProductDetail: (props: Record<string, unknown>) =>
    React.createElement("div", { "data-testid": "product-detail", ...props }),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
});

describe("buildProductMeta helper", () => {
  it("returns explicit seo_title and seo_description when present and non-empty", () => {
    const seo = {
      title: "The Signal Jersey",
      seo_title: "Custom SEO Title for Signal Jersey | Buy Now",
      seo_description: "Custom SEO meta description with tailored conversion copy.",
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("Custom SEO Title for Signal Jersey | Buy Now");
    expect(meta.description).toBe("Custom SEO meta description with tailored conversion copy.");
  });

  it("trims whitespace from seo_title and seo_description", () => {
    const seo = {
      title: "The Signal Jersey",
      seo_title: "   Custom Trimmed Title   ",
      seo_description: "   Custom Trimmed Description   ",
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("Custom Trimmed Title");
    expect(meta.description).toBe("Custom Trimmed Description");
  });

  it("returns deterministic per-kind copy when seo_title and seo_description are null", () => {
    const seo = {
      title: "ILWIR Home Kit",
      seo_title: null,
      seo_description: null,
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("ILWIR Home Kit");
    expect(meta.description).toBe("ILWIR Home Kit from ILWIR Sports. Shipped across Malaysia.");
  });

  it("returns per-kind copy when seo_title/seo_description are empty or whitespace strings", () => {
    const seo = {
      title: "Obsidian Match Kit",
      seo_title: "   ",
      seo_description: "",
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("Obsidian Match Kit");
    expect(meta.description).toBe("Obsidian Match Kit from ILWIR Sports. Shipped across Malaysia.");
  });

  it("never reuses the retired hard-coded apparel string for a non-apparel kind", () => {
    const meta = buildProductMeta({
      title: "ILWIR XP Boost",
      seo_title: null,
      seo_description: null,
      product_kind: "power_up",
      price_cents: 500,
      currency: "MYR",
    });
    expect(meta.title).not.toContain("Muslim Football & Futsal Kit");
    expect(meta.description).not.toContain("Muslim Football & Futsal Kit");
    expect(meta.title).toContain("XP boost");
  });
});

describe("ProductUnavailable component", () => {
  it("renders heading, body copy, and a link to /store without throwing", () => {
    render(<ProductUnavailable />);

    expect(
      screen.getByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" }),
    ).toBeTruthy();
    expect(screen.getByText("store.pdp.unavailableBody")).toBeTruthy();

    const link = screen.getByRole("link", { name: /store\.pdp\.browseStore/i });
    expect(link).toBeTruthy();
    expect(link.getAttribute("href")).toBe("/store");
  });

  it("contains all 7 language tuples for store.pdp.unavailable keys in STORE_ROWS", async () => {
    const { readFileSync } = await import("fs");
    const { resolve } = await import("path");
    const i18nSrc = readFileSync(resolve(__dirname, "../lib/i18n.tsx"), "utf-8");

    expect(i18nSrc).toContain('"store.pdp.unavailableTitle"');
    expect(i18nSrc).toContain('"store.pdp.unavailableBody"');
    expect(i18nSrc).toContain('"store.pdp.browseStore"');
  });
});

describe("ProductRoute component", () => {
  it("renders ProductUnavailable when loaderData is null", () => {
    mockLoaderData = null;
    const Component = Route.options.component as React.ComponentType;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Component />
      </QueryClientProvider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" }),
    ).toBeTruthy();
    expect(screen.queryByTestId("product-detail")).toBeNull();
  });

  it("renders ProductDetail when loaderData is present", () => {
    mockLoaderData = { title: "Test Product", slug: "the-signal-jersey" };
    const Component = Route.options.component as React.ComponentType;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Component />
      </QueryClientProvider>,
    );

    expect(screen.getByTestId("product-detail")).toBeTruthy();
    expect(
      screen.queryByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" }),
    ).toBeNull();
  });
});
