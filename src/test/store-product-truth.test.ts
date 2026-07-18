import { describe, expect, it } from "vitest";
import { CANONICAL_PILLAR_KEYS, validateProductCatalogTruth } from "@/lib/store-product-truth";

const validProduct = {
  title: "ILWIR Training Hoodie",
  slug: "ilwir-training-hoodie",
  description: "A heavyweight training layer designed for disciplined warm-ups and recovery.",
  price_cents: 15500,
  product_images: [{ url: "https://cdn.example.com/hoodie.jpg" }],
  product_variants: [{ size: "M", color: "Obsidian" }],
  metadata: {
    product_type: "Apparel > Training > Hoodies",
    google_product_category: "Apparel & Accessories > Clothing",
    gender: "male",
    age_group: "adult",
    identifier_exists: false,
  },
};

describe("store product catalog truth", () => {
  it("keeps the ILWIR SPORTS five pillars canonical", () => {
    expect(CANONICAL_PILLAR_KEYS).toEqual(["iman", "leadership", "workrate", "ikhlas", "respect"]);
  });

  it("accepts a complete paid product", () => {
    expect(validateProductCatalogTruth(validProduct).ok).toBe(true);
  });

  it("blocks zero-price and missing-media products", () => {
    const result = validateProductCatalogTruth({
      ...validProduct,
      price_cents: 0,
      product_images: [],
    });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Set a verified selling price greater than zero.",
        "Attach at least one stored product image or video poster.",
      ]),
    );
  });

  it("blocks incomplete apparel variants", () => {
    const result = validateProductCatalogTruth({
      ...validProduct,
      product_variants: [{ size: null, color: null }],
    });
    expect(result.errors).toEqual(
      expect.arrayContaining([
        "Every apparel variant requires a size.",
        "Every apparel variant requires a color.",
      ]),
    );
  });
});
