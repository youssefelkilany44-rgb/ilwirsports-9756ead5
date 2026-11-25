// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  fetchLiveStorefrontHome,
  normalizeLiveStorefrontHome,
} from "@/components/store/useStorefrontData";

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

describe("R10-HERO-01: shared live home failure contract", () => {
  it.each(["deployment", "version", "references", "transport"])(
    "preserves a safe %s failure alongside healthy catalog data",
    (stage) => {
      const home = normalizeLiveStorefrontHome([{ id: "grid", title: "Public item" }], {
        sections: [],
        collections: [],
        content_error: { code: "homepage_unavailable", stage, message: "private-database-detail" },
      });
      expect(home.products[0].id).toBe("grid");
      expect(home.contentError).toEqual({ code: "homepage_unavailable", stage });
      expect(JSON.stringify(home)).not.toContain("private-database-detail");
    },
  );

  it.each([null, undefined, false, {}, { sections: [] }])(
    "does not turn malformed or absent homepage content into successful empty content: %s",
    (content) => {
      expect(normalizeLiveStorefrontHome([], content).contentError).toEqual({
        code: "homepage_unavailable",
        stage: "transport",
      });
    },
  );

  it("sanitizes unknown error classifications", () => {
    const result = normalizeLiveStorefrontHome([], {
      sections: [],
      collections: [],
      content_error: { stage: "private-database-detail" },
    });
    expect(result.contentError).toEqual({ code: "homepage_unavailable", stage: "transport" });
  });

  it("preserves the healthy grid on transport failure and clears the error on retry", async () => {
    const grid = vi.fn().mockResolvedValue([{ id: "grid", title: "Public item" }]);
    const content = vi
      .fn()
      .mockRejectedValueOnce(new Error("private-database-detail"))
      .mockResolvedValueOnce({ sections: [], collections: [] });
    const failed = await fetchLiveStorefrontHome(grid, content);
    expect(grid).toHaveBeenCalledWith({ data: { sort: "new", limit: 40 } });
    expect(failed.products[0].id).toBe("grid");
    expect(failed.contentError).toEqual({ code: "homepage_unavailable", stage: "transport" });
    expect(JSON.stringify(failed)).not.toContain("private-database-detail");
    const recovered = await fetchLiveStorefrontHome(grid, content);
    expect(recovered.contentError).toBeUndefined();
    expect(recovered.products[0].id).toBe("grid");
  });

  it("keeps catalog failures in the existing rejecting catalog error path", async () => {
    const failure = new Error("catalog unavailable");
    await expect(
      fetchLiveStorefrontHome(
        vi.fn().mockRejectedValue(failure),
        vi.fn().mockResolvedValue({ sections: [], collections: [] }),
      ),
    ).rejects.toBe(failure);
  });
});

describe("R10-E-01: shared SSR/browser UUID identity", () => {
  it.each(["ABCDEFAB-CDEF-4ABC-8DEF-ABCDEFABCDEF", "AbCdEfAb-cDeF-4aBc-8DeF-AbCdEfAbCdEf"])(
    "matches current public references after normalizing %s",
    async (authoredId) => {
      const id = "abcdefab-cdef-4abc-8def-abcdefabcdef";
      const rows = [{ id: "grid", title: "Unrelated grid item" }];
      const content = {
        sections: [
          { id: "hero", kind: "hero_banner", payload: { featured_product_id: authoredId } },
        ],
        collections: [],
        section_products: [{ id, slug: "lettered-public-jersey", title: "Outside-grid product" }],
      };
      const direct = normalizeLiveStorefrontHome(rows, content);
      const sharedRead = await fetchLiveStorefrontHome(
        vi.fn().mockResolvedValue(rows),
        vi.fn().mockResolvedValue(content),
      );
      for (const home of [direct, sharedRead]) {
        expect(home.sections[0].featured_product_id).toBe(id);
        expect(home.sectionProducts?.[0].id).toBe(home.sections[0].featured_product_id);
        expect(home.products.map((product) => product.id)).toEqual(["grid"]);
      }
    },
  );
});
