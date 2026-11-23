import { describe, expect, it } from "vitest";
import { filterMerchantProducts, formatListedProductPrice } from "@/lib/store/merchant-product-index";

const products = [
  { title: "Obsidian Kit", slug: "obsidian-kit", status: "published", archived_at: null, product_variants: [{ sku: "KIT-BLK-01" }] },
  { title: "Leadership Hoodie", slug: "leadership-hoodie", status: "draft", archived_at: null, product_variants: [{ sku: "HOOD-01" }] },
  { title: "Retired Cap", slug: "retired-cap", status: "published", archived_at: "2026-11-01", product_variants: [] },
  { title: "Coming Soon", slug: "coming-soon", status: "scheduled", archived_at: null, product_variants: [] },
];

describe("Spec037 A07 product index", () => {
  it("searches actual title, slug and SKU fields", () => {
    expect(filterMerchantProducts(products, "kit-blk", "all").map((p) => p.slug)).toEqual(["obsidian-kit"]);
    expect(filterMerchantProducts(products, "HOOdie", "all").map((p) => p.slug)).toEqual(["leadership-hoodie"]);
    expect(filterMerchantProducts(products, "coming-soon", "all").map((p) => p.slug)).toEqual(["coming-soon"]);
  });

  it("separates published, merchant drafts, scheduled and archived", () => {
    expect(filterMerchantProducts(products, "", "published").map((p) => p.slug)).toEqual(["obsidian-kit"]);
    expect(filterMerchantProducts(products, "", "draft").map((p) => p.slug)).toEqual(["leadership-hoodie"]);
    expect(filterMerchantProducts(products, "", "scheduled").map((p) => p.slug)).toEqual(["coming-soon"]);
    expect(filterMerchantProducts(products, "", "archived").map((p) => p.slug)).toEqual(["retired-cap"]);
  });

  it("shows verified listed prices without inventing an amount or currency", () => {
    expect(formatListedProductPrice(7900, "MYR")).toMatch(/79\.00/);
    expect(formatListedProductPrice(0, "MYR")).toMatch(/0\.00/);
    expect(formatListedProductPrice(null, "MYR")).toBe("Price unavailable");
    expect(formatListedProductPrice(7900, null)).toBe("Currency unavailable");
    expect(formatListedProductPrice(Number.NaN, "MYR")).toBe("Price unavailable");
    expect(formatListedProductPrice(-1, "MYR")).toBe("Price unavailable");
  });

  it("does not edit catalog data while filtering", () => {
    const before = JSON.stringify(products);
    filterMerchantProducts(products, "hood", "draft");
    expect(JSON.stringify(products)).toBe(before);
  });
});
