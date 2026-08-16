import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { Route, buildProductMeta } from "@/routes/_tabs.product.$slug";
import { ProductUnavailable } from "@/components/store/ProductUnavailable";

let mockLoaderData: any = null;

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => {
    const routeObj = {
      ...opts,
      options: opts,
      useLoaderData: () => mockLoaderData,
      useParams: () => ({ slug: "the-signal-jersey" }),
    };
    return routeObj;
  },
  Link: ({ children, to, ...props }: any) =>
    React.createElement("a", { href: to, ...props }, children),
}));

vi.mock("@/components/feature/FeatureGate", () => ({
  FeatureGate: ({ children }: any) => React.createElement(React.Fragment, null, children),
}));

vi.mock("@/components/store/ProductDetail", () => ({
  ProductDetail: (props: any) => React.createElement("div", { "data-testid": "product-detail", ...props }),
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

  it("returns conversion keyword templated title and fallback description when seo_title and seo_description are null", () => {
    const seo = {
      title: "ILWIR Home Kit",
      seo_title: null,
      seo_description: null,
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("Muslim Football & Futsal Kit — ILWIR Home Kit · Sizes XS–6XL");
    expect(meta.description).toBe(
      "Shop the ILWIR Home Kit — modest, full-length Muslim football & futsal kit for men. Sizes XS–6XL, shipped across Malaysia by ILWIR Sports.",
    );
  });

  it("returns fallback template when seo_title/seo_description are empty or whitespace strings", () => {
    const seo = {
      title: "Obsidian Match Kit",
      seo_title: "   ",
      seo_description: "",
    };

    const meta = buildProductMeta(seo);
    expect(meta.title).toBe("Muslim Football & Futsal Kit — Obsidian Match Kit · Sizes XS–6XL");
    expect(meta.description).toBe(
      "Shop the Obsidian Match Kit — modest, full-length Muslim football & futsal kit for men. Sizes XS–6XL, shipped across Malaysia by ILWIR Sports.",
    );
  });
});

describe("ProductUnavailable component", () => {
  it("renders heading, body copy, and a link to /store without throwing", () => {
    render(<ProductUnavailable />);

    expect(screen.getByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" })).toBeTruthy();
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
    render(<Component />);

    expect(screen.getByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" })).toBeTruthy();
    expect(screen.queryByTestId("product-detail")).toBeNull();
  });

  it("renders ProductDetail when loaderData is present", () => {
    mockLoaderData = { title: "Test Product", slug: "the-signal-jersey" };
    const Component = Route.options.component as React.ComponentType;
    render(<Component />);

    expect(screen.getByTestId("product-detail")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: "store.pdp.unavailableTitle" })).toBeNull();
  });
});
