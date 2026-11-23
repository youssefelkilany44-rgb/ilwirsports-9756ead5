import { describe, it, expect } from "vitest";
import { productReadinessSignals } from "@/lib/mcp/tools/_product-readiness";

describe("Spec 037 merchant MCP diagnostics for free digital products", () => {
  const ebook = { product_kind:"digital_download", billing_model:"free", price_cents:0,
    currency:"MYR", inventory_policy:"unlimited" };

  it("recognizes RM0 as a valid declared FREE price", () => {
    expect(productReadinessSignals(ebook,0,false).validPrice).toBe(true);
    expect(productReadinessSignals({ ...ebook, billing_model:"one_time" },0,false).validPrice).toBe(false);
  });

  it("never calls an unattached digital file available despite unlimited inventory", () => {
    const r = productReadinessSignals(ebook,0,false);
    expect(r.available).toBe(false);
    expect(r.availabilityNote).toContain("No current private");
    expect(r.requiresDigitalAsset).toBe(true);
  });

  it("recognizes an attached private digital download without physical stock", () => {
    const r = productReadinessSignals(ebook,0,true);
    expect(r.available).toBe(true);
    expect(r.availabilityNote).toBeUndefined();
  });

  it("keeps physical products stock-gated unless preorders are enabled", () => {
    const p={product_kind:"physical",billing_model:"one_time",price_cents:7900,
      currency:"MYR", inventory_policy:"finite"};
    expect(productReadinessSignals(p,0,false).available).toBe(false);
    expect(productReadinessSignals({...p,preorder:true},0,false).available).toBe(true);
    expect(productReadinessSignals(p,1,false).available).toBe(true);
  });

  it("rejects wrong currency and incoherent free prices", () => {
    expect(productReadinessSignals({...ebook,currency:"USD"},0,true).validPrice).toBe(false);
    expect(productReadinessSignals({...ebook,price_cents:200},0,true).validPrice).toBe(false);
  });
});
