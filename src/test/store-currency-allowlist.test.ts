import { describe, expect, it } from "vitest";
import { productSchema, ALLOWED_STORE_CURRENCIES } from "@/lib/store-product-schema";
import { formatPriceCents } from "@/lib/store-pricing";

describe("S-G07 Currency Allow-list & Write Boundary (FR-053 truthfulness)", () => {
  const validProduct = {
    title: "ILWIR Match Kit",
    slug: "ilwir-match-kit",
    price_cents: 7900,
  };

  it("exports ALLOWED_STORE_CURRENCIES allowlist containing MYR, SGD, USD", () => {
    expect(ALLOWED_STORE_CURRENCIES).toContain("MYR");
    expect(ALLOWED_STORE_CURRENCIES).toContain("SGD");
    expect(ALLOWED_STORE_CURRENCIES).toContain("USD");
  });

  it("defaults currency to MYR when omitted", () => {
    const res = productSchema.parse(validProduct);
    expect(res.currency).toBe("MYR");
  });

  it("accepts allowed currencies in both lower and uppercase", () => {
    expect(productSchema.parse({ ...validProduct, currency: "myr" }).currency).toBe("MYR");
    expect(productSchema.parse({ ...validProduct, currency: "SGD" }).currency).toBe("SGD");
    expect(productSchema.parse({ ...validProduct, currency: "usd" }).currency).toBe("USD");
  });

  it("negative control: rejects saving currency 'XXX' at write boundary", () => {
    const result = productSchema.safeParse({ ...validProduct, currency: "XXX" });
    expect(result.success).toBe(false);
  });

  it("negative control: rejects saving currency 'MRM' (data typo) at write boundary", () => {
    const result = productSchema.safeParse({ ...validProduct, currency: "MRM" });
    expect(result.success).toBe(false);
  });

  it("formatPriceCents sanitizes unknown/invalid currency to MYR instead of echoing dirty data", () => {
    expect(formatPriceCents(7900, "MRM")).toBe("MYR 79.00");
    expect(formatPriceCents(7900, "XXX")).toBe("MYR 79.00");
    expect(formatPriceCents(7900, "SGD")).toBe("SGD 79.00");
    expect(formatPriceCents(7900, "USD")).toBe("USD 79.00");
    expect(formatPriceCents(7900, "MYR")).toBe("MYR 79.00");
  });
});
