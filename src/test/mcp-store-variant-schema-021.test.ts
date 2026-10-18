// 021 T042 / FR-026 — the MCP variant input is typed and strict. Unknown keys and gtin/mpn are refused, a blank
// SKU normalises to NULL (so blank-SKU variants never collide), and the list is bounded at 100.
import { describe, expect, it } from "vitest";
import { normalizeVariantInput, variantInputSchema, variantsInputSchema, VARIANT_MAX } from "@/lib/store-variant-input";

const base = { sku: "SKU-1", stock: 3, price_cents: 1200 };

describe("021 T042 variant input contract", () => {
  it("accepts an owned variant and an optional package link", () => {
    expect(variantInputSchema.safeParse({ ...base, size: "M", color: "black" }).success).toBe(true);
    expect(variantInputSchema.safeParse({ ...base, package_id: "00000000-0000-4000-8000-0000000000aa" }).success).toBe(true);
  });

  it("refuses gtin, mpn and any other unknown key, so manufacturer identifiers are never set here", () => {
    expect(variantInputSchema.safeParse({ ...base, gtin: "12345678" }).success).toBe(false);
    expect(variantInputSchema.safeParse({ ...base, mpn: "ABC" }).success).toBe(false);
    expect(variantInputSchema.safeParse({ ...base, title: "Not a column" }).success).toBe(false);
  });

  it("requires stock and price to be non-negative integers", () => {
    expect(variantInputSchema.safeParse({ ...base, stock: -1 }).success).toBe(false);
    expect(variantInputSchema.safeParse({ ...base, price_cents: 12.5 }).success).toBe(false);
  });

  it("keeps sku as a present key that may be null for a blank-SKU variant", () => {
    expect(variantInputSchema.safeParse({ stock: 0, price_cents: 0 }).success).toBe(false);
    expect(variantInputSchema.safeParse({ ...base, sku: null }).success).toBe(true);
  });

  it("normalises a blank or padded SKU to NULL or a trimmed value, before hashing and before the database", () => {
    const [blank, padded] = normalizeVariantInput([
      { ...base, sku: "   " },
      { ...base, sku: "  SKU-2  " },
    ]);
    expect(blank.sku).toBeNull();
    expect(padded.sku).toBe("SKU-2");
  });

  it("bounds the set at 100 variants, and an empty list is structurally valid (the RPC then needs clear)", () => {
    expect(VARIANT_MAX).toBe(100);
    expect(variantsInputSchema.safeParse(Array.from({ length: 101 }, () => base)).success).toBe(false);
    expect(variantsInputSchema.safeParse([]).success).toBe(true);
  });
});
