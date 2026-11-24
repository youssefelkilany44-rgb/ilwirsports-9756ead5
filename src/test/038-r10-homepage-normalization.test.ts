// @vitest-environment node
import { describe, expect, it } from "vitest";
import { normalizeLiveStorefrontHome } from "@/components/store/useStorefrontData";

describe("R10: shared browser and SSR featured-product payload", () => {
  it("carries current public section products without changing the grid or its count", () => {
    const result = normalizeLiveStorefrontHome([{ id: "grid", title: "Grid item" }], {
      sections: [],
      collections: [],
      section_products: [
        {
          id: "featured",
          slug: "featured-public",
          title: "Featured item",
          price_cents: 7900,
          currency: "MYR",
          status: "published",
          thumb_url: "/store/featured.png",
          product_variants: [{ id: "variant", stock: 8, available: 3, price_cents: 7500 }],
        },
      ],
    });
    expect(result.products.map((product) => product.id)).toEqual(["grid"]);
    expect(result.sectionProducts).toHaveLength(1);
    expect(result.sectionProducts?.[0]).toMatchObject({
      id: "featured",
      price_cents: 7900,
      thumb_url: "/store/featured.png",
      product_variants: [{ id: "variant", available: 3, price_cents: 7500 }],
    });
  });

  it("never substitutes raw snapshot products or malformed references for public section products", () => {
    for (const section_products of [undefined, null, false, "private", {}]) {
      expect(
        normalizeLiveStorefrontHome([], {
          section_products,
          products: [{ id: "private-snapshot" }],
          sections: [],
          collections: [],
        }),
      ).toEqual({ products: [], collections: [], sections: [] });
    }
  });
});
