import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PUBLIC_PRODUCT_COLUMNS } from "@/lib/store-public-catalogue.server";

/**
 * The importer stores a 512x512 WebP square thumbnail on products.thumb_url
 * (migration 20260823170000), but it was written and never read. These static
 * guards keep the grid card actually using it — smaller bytes, same crop — while
 * the full hero image keeps driving the cart-fly animation and the PDP.
 */
describe("storefront thumb_url is projected end-to-end", () => {
  it("the public catalogue projection selects thumb_url", () => {
    // The projection moved out of the query and into one shared constant when
    // the public catalogue boundary landed (migration 20260907040000). Asserting
    // the constant is stronger than slicing the file: it is the single string
    // every public read actually sends.
    expect(PUBLIC_PRODUCT_COLUMNS).toContain("thumb_url");
  });

  it("the StorefrontProduct type carries thumb_url", () => {
    const t = readFileSync("src/components/store/types.ts", "utf8");
    expect(t).toMatch(/thumb_url\?: string \| null/);
  });

  it("the mapper maps thumb_url with an empty-string guard", () => {
    const m = readFileSync("src/components/store/useStorefrontData.ts", "utf8");
    expect(m).toContain("thumb_url: typeof p.thumb_url === \"string\" && p.thumb_url.length > 0");
  });

  it("the grid card prefers thumb_url but keeps the hero for the cart-fly", () => {
    const s = readFileSync("src/components/store/Storefront.tsx", "utf8");
    expect(s).toContain("const cardThumb = p.thumb_url || firstImg");
    // the hero image, not the thumb, is what the cart animation flies
    expect(s).toContain("const img = firstImg");
    // SmartImage renders the card thumb
    expect(s).toMatch(/src=\{cardThumb\}/);
  });
});
