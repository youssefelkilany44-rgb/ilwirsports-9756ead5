import { describe, expect, it } from "vitest";
import {
  CANONICAL_PILLAR_KEYS,
  requireExistingProductRead,
  shouldValidateProductCatalogTruth,
  validateProductCatalogTruth,
} from "@/lib/store-product-truth";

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
  it("fails closed when an existing-product pre-read errors", () => {
    expect(() =>
      requireExistingProductRead({ error: { message: "schema cache unavailable" }, data: null }),
    ).toThrow("Product read failed: schema cache unavailable");
  });

  it("fails closed when an existing product disappeared before save", () => {
    expect(() => requireExistingProductRead({ error: null, data: null })).toThrow(
      "Product not found",
    );
  });

  it("returns the row only after a successful existing-product read", () => {
    const row = { id: "product-1", is_active: true };
    expect(requireExistingProductRead({ error: null, data: row })).toBe(row);
  });

  it("does not apply publish-only checks to an ordinary edit of a live product", () => {
    expect(
      shouldValidateProductCatalogTruth({
        intent: "edit",
        existed: true,
        wasActive: true,
        willBeActive: true,
      }),
    ).toBe(false);
  });

  it("keeps catalog truth strict for explicit publication and activation", () => {
    expect(
      shouldValidateProductCatalogTruth({
        intent: "publish",
        existed: true,
        wasActive: true,
        willBeActive: true,
      }),
    ).toBe(true);
    expect(
      shouldValidateProductCatalogTruth({
        intent: "edit",
        existed: false,
        wasActive: false,
        willBeActive: true,
      }),
    ).toBe(true);
  });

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
