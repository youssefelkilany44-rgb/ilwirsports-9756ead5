/**
 * §6 product-capability seam: legacy parity + future-column behavior.
 *
 * The resolver must reproduce the old product_kind switch byte-for-byte for
 * today's catalog (physical / power_up / preorder / null / unknown), and
 * prefer §6 capability columns when a future product declares them.
 */
import { describe, it, expect } from "vitest";
import { resolveProductCapabilities } from "@/lib/product-capabilities";

describe("§6 product capabilities — legacy parity", () => {
  it("physical non-preorder: stock-gated + shipped, no catalog bypass", () => {
    expect(resolveProductCapabilities({ product_kind: "physical", preorder: false })).toEqual({
      supported: true,
      needsStockGate: true,
      needsShipping: true,
      catalogBypass: false,
    });
  });

  it("physical preorder: skips stock gate but still ships", () => {
    expect(resolveProductCapabilities({ product_kind: "physical", preorder: true })).toEqual({
      supported: true,
      needsStockGate: false,
      needsShipping: true,
      catalogBypass: false,
    });
  });

  it("power_up: skips stock + shipping, bypasses catalog visibility", () => {
    expect(resolveProductCapabilities({ product_kind: "power_up" })).toEqual({
      supported: true,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: true,
    });
  });

  it("null kind keeps the caller legacy path (unsupported, no capabilities)", () => {
    expect(resolveProductCapabilities({ product_kind: null })).toEqual({
      supported: false,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: false,
    });
  });

  it("unknown kinds are unsupported (callers refuse, never guess)", () => {
    const caps = resolveProductCapabilities({ product_kind: "subscription" });
    expect(caps.supported).toBe(false);
    expect(caps.needsStockGate).toBe(false);
    expect(caps.needsShipping).toBe(false);
    expect(caps.catalogBypass).toBe(false);
  });
});

describe("§6 product capabilities — future columns win when present", () => {
  it("digital download: no stock gate, no shipping", () => {
    const caps = resolveProductCapabilities({
      product_kind: "digital",
      fulfillment_type: "digital",
      inventory_policy: "unlimited",
      delivery_method: "download",
    });
    // Declared rows additionally expose their atoms (FR-221) and a `refused`
    // flag; the four load-bearing capability answers are unchanged.
    expect(caps).toMatchObject({
      supported: true,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: false,
      refused: false,
      fulfillmentType: "digital",
      deliveryMethod: "download",
    });
  });

  it("finite-inventory future kind is stock-gated even with a novel kind string", () => {
    const caps = resolveProductCapabilities({
      product_kind: "event_fee",
      fulfillment_type: "entitlement",
      inventory_policy: "finite",
      delivery_method: "event_access",
    });
    expect(caps).toMatchObject({
      supported: true,
      needsStockGate: true,
      needsShipping: false,
      catalogBypass: true,
      refused: false,
    });
  });

  it("future row without fulfillment_type is unsupported (declaration incomplete)", () => {
    expect(
      resolveProductCapabilities({ product_kind: "digital", inventory_policy: "unlimited" })
        .supported,
    ).toBe(false);
  });
});
