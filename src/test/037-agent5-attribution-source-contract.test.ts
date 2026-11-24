/**
 * Spec037 A11 — source wiring regression for the canonical merchant-feed
 * identifier. Behavior tests are in 026-meta-pixel-feed-ids.test.ts.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("merchant-feed/checkout event identifier wiring", () => {
  it("public physical feed uses the shared catalog variant identifier", () => {
    const file = source("lib/store-feed.server.ts");
    expect(file).toContain("catalogVariantItemId(p.id, v.id)");
  });
  it("the public PDP emits live ViewContent with a product:variant identifier", () => {
    const file = source("components/store/ProductDetail.tsx");
    expect(file).toContain("catalogVariantItemId(product?.id, quoteVariantId)");
    expect(file).toContain('source !== "live" || mode !== "real"');
    expect(file).toContain("item_id: catalogViewId");
  });
  it("AddToCart emits only for real, feed-addressable live cart changes", () => {
    const file = source("components/store/useAddToCartFlow.ts");
    expect(file).toContain("catalogVariantItemId(productId, variantId)");
    expect(file).toContain('source === "live" && mode === "real" && feedItemId');
    expect(file).toContain("item_id: feedItemId");
  });
  it("checkout uses server quote identifiers and skips preview events", () => {
    const file = source("components/store/Checkout.tsx");
    expect(file).toContain("catalogItemIdFromQuote(item.variant_id, lines)");
    expect(file).not.toContain("?? item.id");
    expect(file).toContain('source !== "live" || !quoteQuery.data');
  });
  it("paid Purchase never prioritizes order-item UUID and excludes sandbox", () => {
    const file = source("routes/checkout.success.tsx");
    expect(file).toContain("catalogItemIdFromQuote(item.variant_id, purchaseOrder.commerce_quote?.lines)");
    expect(file).toContain('orderPaymentMode(purchaseOrder) === "sandbox"');
    expect(file).not.toContain("item_id: item.id ?? item.variant_id");
    expect(file).toContain("if (!catalogItems.length || catalogItems.some((item) => item === null)) return;");
  });
});
