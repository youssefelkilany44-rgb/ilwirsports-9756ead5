import { describe, expect, it } from "vitest";
import { resolveShippingRegion, computeShippingFromRate } from "@/lib/store-shipping";

describe("resolveShippingRegion", () => {
  it("maps country names (case-insensitive)", () => {
    expect(resolveShippingRegion("Malaysia")).toBe("MY");
    expect(resolveShippingRegion("malaysia")).toBe("MY");
    expect(resolveShippingRegion("Singapore")).toBe("SG");
    expect(resolveShippingRegion("Brunei")).toBe("BN");
    expect(resolveShippingRegion("Thailand")).toBe("TH");
    expect(resolveShippingRegion("Indonesia")).toBe("ID");
  });

  it("maps ISO codes without substring collisions", () => {
    expect(resolveShippingRegion("my")).toBe("MY");
    expect(resolveShippingRegion("SG")).toBe("SG");
    expect(resolveShippingRegion("ID")).toBe("ID");
    // 'India' contains 'id' but must NOT resolve to Indonesia.
    expect(resolveShippingRegion("India")).toBe("INTL");
    expect(resolveShippingRegion("id")).toBe("ID");
  });

  it("keeps a lenient Malaysia fallback for legacy free text", () => {
    expect(resolveShippingRegion("Malaysia (West)")).toBe("MY");
  });

  it("falls back to INTL for unknown/empty", () => {
    expect(resolveShippingRegion("")).toBe("INTL");
    expect(resolveShippingRegion(null)).toBe("INTL");
    expect(resolveShippingRegion(undefined)).toBe("INTL");
    expect(resolveShippingRegion("Australia")).toBe("INTL");
  });
});

describe("computeShippingFromRate", () => {
  it("returns 0 when subtotal meets free_above threshold", () => {
    expect(
      computeShippingFromRate({ region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, 30000),
    ).toBe(0);
  });
  it("returns the flat rate below the threshold", () => {
    expect(
      computeShippingFromRate({ region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" }, 7900),
    ).toBe(1000);
  });
  it("returns the flat rate when there is no free threshold", () => {
    expect(
      computeShippingFromRate({ region: "SG", rate_cents: 2200, free_above_cents: null, currency: "MYR" }, 999999),
    ).toBe(2200);
  });
  it("returns 0 when no rate exists", () => {
    expect(computeShippingFromRate(undefined, 1000)).toBe(0);
  });
});
