import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  canonicalFromFirecrawlProduct, firecrawlImportConfigured, firecrawlProductAdapter,
} from "@/lib/firecrawl-product-adapter.server";

const url = "https://shop.example/products/trail-shirt";
const product = {
  title: "Trail Shirt", brand: "Source Brand", category: "Sportswear",
  description: "A documented product listing with factual details.",
  variants: [{
    id: "v1", sku: "T-BLK", values: { color: "Black", size: "M", fit: "Regular" },
    price: { amount: 79.95, currency: "MYR" },
    availability: { inStock: true },
    images: [{ url: "https://shop.example/media/black.jpg" }],
  }],
};
const mocks = vi.hoisted(() => ({ guard: vi.fn() }));
vi.mock("@/lib/ssrf-guard.server", () => ({
  assertSafeUrl: mocks.guard,
  SsrfBlockedError: class SsrfBlockedError extends Error {},
}));
beforeEach(() => {
  vi.stubEnv("ILWIR_FIRECRAWL_IMPORT_ENABLED", "");
  vi.stubEnv("FIRECRAWL_API_KEY", "");
  mocks.guard.mockReset();
  mocks.guard.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Spec036 A40/A42/A43 — Firecrawl official product v2 safe preview", () => {
  it("maps sourced variant money and availability without inventing stock units or resale permissions", () => {
    const p = canonicalFromFirecrawlProduct(product, url, new Date("2026-11-14T14:00:00Z"));
    expect(p.extractor).toBe("firecrawl_product");
    expect(p.source_url).toBe(url);
    expect(p.source_product_id).toBeNull();
    expect(p.title).toBe("Trail Shirt");
    expect(p.supplier_price_cents).toBe(7995);
    expect(p.currency).toBe("MYR");
    expect(p.stock_signal).toBe("in_stock");
    expect(p.images).toEqual(["https://shop.example/media/black.jpg"]);
    expect(p.variants).toMatchObject([{
      size: "M", color: "Black", sku: "T-BLK", price_cents: 7995,
      stock: null, raw_options: { fit: "Regular" },
    }]);
    expect(p.warnings.join(" ")).toMatch(/reuse rights/);
  });
  it("keeps differing variant amounts and missing currency outside single product totals", () => {
    const p = canonicalFromFirecrawlProduct({ ...product, variants: [
      { ...product.variants[0], price: { amount: 7, currency: "MYR" } },
      { ...product.variants[0], id: "v2", price: { amount: 13, currency: "MYR" } },
    ] }, url);
    expect(p.supplier_price_cents).toBeNull();
    expect(p.variants.map(v => v.price_cents)).toEqual([700,1300]);
    expect(p.warnings.join(" ")).toMatch(/Variant prices differ/);
    const missing = canonicalFromFirecrawlProduct({ ...product, variants: [
      { ...product.variants[0], price: { amount: 7, currency: "USDX" } },
    ] }, url);
    expect(missing.currency).toBeNull();
    expect(missing.supplier_price_cents).toBeNull();
  });
  it("does not call any provider unless both project gate and server key are configured", async () => {
    const fetchSafe = vi.fn();
    expect(firecrawlImportConfigured()).toBe(false);
    await expect(firecrawlProductAdapter.extract(url,{fetchSafe})).rejects.toThrow(/not configured/);
    expect(fetchSafe).not.toHaveBeenCalled();
    expect(mocks.guard).not.toHaveBeenCalled();
    vi.stubEnv("FIRECRAWL_API_KEY","test-not-real");
    expect(firecrawlImportConfigured()).toBe(false);
  });
  it("when explicitly configured sends only a product-format request and returns a read-only canonical preview", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY","test-not-real");
    vi.stubEnv("ILWIR_FIRECRAWL_IMPORT_ENABLED","1");
    const fetchSafe = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, data: { product },
    }),{status:200,headers:{"Content-Type":"application/json"}}));
    const p = await firecrawlProductAdapter.extract(url,{fetchSafe});
    expect(p.title).toBe("Trail Shirt");
    expect(mocks.guard).toHaveBeenCalledWith(url);
    expect(fetchSafe).toHaveBeenCalledTimes(1);
    const [endpoint,init,timeout] = fetchSafe.mock.calls[0];
    expect(endpoint).toBe("https://api.firecrawl.dev/v2/scrape");
    expect(timeout).toBe(25000);
    expect(JSON.parse(init.body)).toEqual({url,formats:["product"],onlyMainContent:true});
    expect(init.method).toBe("POST");
    expect(p.raw_source_reference).toBe("firecrawl:v2/product");
  });
  it("fails closed on no product and on a rejected private/internal URL", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY","test-not-real");
    vi.stubEnv("ILWIR_FIRECRAWL_IMPORT_ENABLED","1");
    const fetchSafe = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: true, data: { warning: "No product found" },
    }),{status:200}));
    await expect(firecrawlProductAdapter.extract(url,{fetchSafe}))
      .rejects.toThrow(/did not find/);
    mocks.guard.mockRejectedValueOnce(Object.assign(new Error("internal URL"),{name:"SsrfBlockedError"}));
    fetchSafe.mockClear();
    await expect(firecrawlProductAdapter.extract("http://localhost/private",{fetchSafe}))
      .rejects.toThrow(/internal URL/);
    expect(fetchSafe).not.toHaveBeenCalled();
  });
  it("admin and MCP expose opt-in only; default import chain never charges Firecrawl", () => {
    const fn = readFileSync("src/lib/product-import.functions.ts","utf8");
    expect(fn).toContain('opts.preferredExtractor === "firecrawl_product"');
    expect(fn).toContain("firecrawlProductAdapter");
    const panel = readFileSync("src/routes/admin.store.products/-import-sources-panel.tsx","utf8");
    expect(panel).toContain('fetchSingle("firecrawl_product")');
    expect(panel).toContain('data-testid="firecrawl-product-preview"');
    const mcp = readFileSync("src/lib/mcp/tools/store-import-marketplace-product.ts","utf8");
    expect(mcp).toContain('"firecrawl_product"');
  });
});
