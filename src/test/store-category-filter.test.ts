/**
 * The storefront category chips must be able to MATCH something.
 *
 * THE BUG
 *
 * The chips offer jerseys / hoodies / shorts / socks / accessories and filtered
 * on `metadata.category` — a key nothing ever wrote. The admin dialog writes
 * `product_type` and only reads `category` as a legacy alias
 * (src/routes/admin.store.products/-product-dialog.tsx:153):
 *
 *     product_type: meta.product_type || meta.category || "",
 *
 * So for any product created by the current dialog, `metadata.category` was
 * undefined, the comparison was `"" === "jerseys"` → false, and every chip
 * returned an EMPTY SET. A filter control that cannot match is a dead control.
 *
 * The fix mirrors the admin's own precedence in the other direction, so legacy
 * rows (with `category`) and current rows (with `product_type`) both work.
 */
import { describe, expect, it } from "vitest";
import { categoryOf, matchesCategory, normalizeCategory } from "@/lib/store-category";

describe("categoryOf — same precedence the admin dialog uses", () => {
  it("reads the CURRENT key (`product_type`)", () => {
    // This is the case that was broken: the dialog writes product_type.
    expect(categoryOf({ metadata: { product_type: "jerseys" } })).toBe("jersey");
  });

  it("still reads the LEGACY key (`category`)", () => {
    expect(categoryOf({ metadata: { category: "hoodies" } })).toBe("hoodie");
  });

  it("prefers a recognized current product_type over the legacy category", () => {
    expect(categoryOf({ metadata: { category: "shorts", product_type: "socks" } })).toBe("sock");
  });

  it("falls back from blank product_type and ignores blank legacy categories", () => {
    expect(categoryOf({ metadata: { category: "jerseys", product_type: "  " } })).toBe("jersey");
    expect(categoryOf({ metadata: { category: "", product_type: "Jersey" } })).toBe("jersey");
  });

  it("keeps the live catalogue's specific category with broad merchant taxonomy", () => {
    expect(matchesCategory({ metadata: { category: "jerseys", product_type: "Apparel & Accessories > Clothing > Sports Uniforms" } }, "jerseys")).toBe(true);
  });

  it("normalizes Accessory and Accessories without fuzzy matching", () => {
    expect(matchesCategory({ metadata: { product_type: "Accessory" } }, "accessories")).toBe(true);
    expect(normalizeCategory("dress")).toBe("dress");
  });

  it("returns empty for a product with no metadata, no category, or a non-string", () => {
    expect(categoryOf({})).toBe("");
    expect(categoryOf({ metadata: null })).toBe("");
    expect(categoryOf({ metadata: {} })).toBe("");
    expect(categoryOf({ metadata: { category: 42 } })).toBe("");
    expect(categoryOf({ metadata: { category: null } })).toBe("");
  });
});

describe("matchesCategory — the chips can actually match", () => {
  it("REGRESSION: a product written by the current dialog matches its chip", () => {
    // Before the fix this was `"" === "jerseys"` → false → empty results.
    expect(matchesCategory({ metadata: { product_type: "jerseys" } }, "jerseys")).toBe(true);
  });

  it("matches across a singular/plural difference", () => {
    // Chip labels are plural; a free-text product_type is often singular.
    expect(matchesCategory({ metadata: { product_type: "Jersey" } }, "jerseys")).toBe(true);
    expect(matchesCategory({ metadata: { product_type: "jerseys" } }, "jerseys")).toBe(true);
    expect(matchesCategory({ metadata: { product_type: "Hoodie" } }, "hoodies")).toBe(true);
    expect(matchesCategory({ metadata: { product_type: "accessories" } }, "accessories")).toBe(true);
  });

  it("is case- and whitespace-insensitive", () => {
    expect(matchesCategory({ metadata: { product_type: "  SOCKS " } }, "socks")).toBe(true);
  });

  it('"all" always matches, including a product with no category at all', () => {
    expect(matchesCategory({ metadata: {} }, "all")).toBe(true);
    expect(matchesCategory({}, "all")).toBe(true);
  });

  it("does NOT match a different category", () => {
    // Must stay a real filter, not a rubber stamp.
    expect(matchesCategory({ metadata: { product_type: "jerseys" } }, "socks")).toBe(false);
  });

  it("does not match a product with no category when a specific chip is active", () => {
    // A product with no category must not silently appear under every chip.
    expect(matchesCategory({ metadata: {} }, "jerseys")).toBe(false);
  });

  it("is deliberately NOT a fuzzy match", () => {
    // Substring matching would put "jersey shorts" under BOTH chips. Equality
    // after normalisation is intentional.
    expect(matchesCategory({ metadata: { product_type: "jersey shorts" } }, "jerseys")).toBe(false);
  });
});

describe("normalizeCategory", () => {
  it("lowercases, trims and drops one trailing plural s", () => {
    expect(normalizeCategory("  Jerseys ")).toBe("jersey");
    expect(normalizeCategory("socks")).toBe("sock");
    expect(normalizeCategory("accessories")).toBe("accessory");
  });

  it("is applied to BOTH sides, so equality still holds for odd words", () => {
    // Trailing-s stripping is crude, but because both sides get the same
    // treatment, the comparison stays correct.
    expect(matchesCategory({ metadata: { product_type: "dress" } }, "dress")).toBe(true);
  });
});
