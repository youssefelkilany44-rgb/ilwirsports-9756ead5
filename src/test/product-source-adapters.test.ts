/**
 * Source-routing + canonical normalization tests for the product importer.
 *
 * These assert the truth rules, not the happy path only:
 *  - a protected marketplace is never treated as a static HTML page first
 *  - variants survive extraction instead of being flattened
 *  - unmodelled option dimensions are kept, not discarded
 *  - a source that proves nothing yields nulls + recovery, never invented facts
 */
import { describe, expect, it } from "vitest";
import {
  detectSourceProvider,
  emptyCanonical,
  hasProductTruth,
  isProtectedMarketplace,
  scoreConfidence,
  sourceProductIdFromUrl,
} from "@/lib/product-source-types";
import {
  adaptersForUrl,
  canonicalFromApifyItem,
  mapVariantOptions,
} from "@/lib/product-source-adapters.server";
import { normalizeImportedProduct } from "@/lib/product-import-normalize";

describe("source detection", () => {
  it("detects marketplaces and generic pages", () => {
    expect(detectSourceProvider("https://shopee.com.my/product/123/456")).toBe("shopee");
    expect(detectSourceProvider("https://www.aliexpress.com/item/100500.html")).toBe("aliexpress");
    expect(detectSourceProvider("https://brand.example/products/boot")).toBe("generic");
    expect(detectSourceProvider("https://mobile.yangkeduo.com/goods.html?goods_id=1234567")).toBe("pinduoduo");
    expect(detectSourceProvider("https://www.pinduoduo.com/goods.html?goods_id=1234567")).toBe("pinduoduo");
    expect(detectSourceProvider("https://www.temu.com/product.html?goods_id=99887766")).toBe("temu");
    expect(detectSourceProvider("https://temu.to/redirect")).toBe("temu");
    expect(detectSourceProvider("https://temu.com.evil.example/goods")).toBe("generic");
    expect(detectSourceProvider("https://notyangkeduo.com/goods")).toBe("generic");
    expect(detectSourceProvider("not a url")).toBe("generic");
  });

  it("marks JS/anti-bot marketplaces as protected", () => {
    expect(isProtectedMarketplace("shopee")).toBe(true);
    expect(isProtectedMarketplace("pinduoduo")).toBe(true);
    expect(isProtectedMarketplace("temu")).toBe(true);
    expect(isProtectedMarketplace("generic")).toBe(false);
  });

  it("reads the source product id from the URL when encoded", () => {
    expect(sourceProductIdFromUrl("https://www.aliexpress.com/item/100500.html")).toBe("100500");
    expect(sourceProductIdFromUrl("https://shopee.com.my/thing-i.123.456")).toBe("123.456");
    expect(sourceProductIdFromUrl("https://brand.example/p/boot")).toBeNull();
    expect(sourceProductIdFromUrl("https://mobile.yangkeduo.com/goods.html?goods_id=1234567&foo=bar")).toBe("1234567");
    expect(sourceProductIdFromUrl("https://www.temu.com/goods.html?goods_id=99887766")).toBe("99887766");
    expect(sourceProductIdFromUrl("https://other.example/goods.html?goods_id=99887766")).toBeNull();
    expect(sourceProductIdFromUrl("https://www.temu.com/goods.html?goods_id=not-a-number")).toBeNull();
  });
});

describe("adapter routing", () => {
  it("never puts direct HTML first for a protected marketplace", () => {
    const order = adaptersForUrl("https://shopee.com.my/product/1/2").map((a) => a.extractor);
    expect(order[0]).not.toBe("direct_html");
    expect(order).toContain("public_reader");
  });

  it("uses the protected-marketplace routing for Pinduoduo and Temu, not naive HTML first", () => {
    for (const url of [
      "https://mobile.yangkeduo.com/goods.html?goods_id=1234567",
      "https://www.temu.com/goods.html?goods_id=99887766",
    ]) {
      const order = adaptersForUrl(url).map((a) => a.extractor);
      expect(order[0]).not.toBe("direct_html");
      expect(order).toContain("public_reader");
    }
  });

  it("uses direct HTML first for a normal public product page", () => {
    const order = adaptersForUrl("https://brand.example/products/boot").map((a) => a.extractor);
    expect(order[0]).toBe("direct_html");
  });
});

describe("variant mapping", () => {
  it("maps size/colour and keeps unmodelled dimensions as raw options", () => {
    const v = mapVariantOptions({
      id: "v1",
      sku: "SKU-1",
      price: 49.5,
      stock: 7,
      options: [
        { name: "Size", value: "M" },
        { name: "Colour", value: "Obsidian" },
        { name: "Length", value: "Tall" },
      ],
    });
    expect(v.size).toBe("M");
    expect(v.color).toBe("Obsidian");
    expect(v.sku).toBe("SKU-1");
    expect(v.price_cents).toBe(4950);
    expect(v.stock).toBe(7);
    expect(v.raw_options).toEqual({ length: "Tall" });
  });

  it("leaves unproven fields null instead of guessing", () => {
    const v = mapVariantOptions({ options: {} });
    expect(v.size).toBeNull();
    expect(v.stock).toBeNull();
    expect(v.price_cents).toBeNull();
    expect(v.gtin).toBeNull();
  });
});

describe("apify item → canonical", () => {
  const item = {
    title: "Training Tee",
    description: "Breathable training tee for indoor futsal sessions and gym work.",
    images: ["https://cdn.example/1.jpg", { url: "https://cdn.example/2.jpg" }],
    price: 39,
    currency: "MYR",
    itemId: "998877",
    variations: [
      { id: "a", options: { size: "M", colour: "Black" }, price: 39, stock: 3 },
      { id: "b", options: { size: "L", colour: "Black" }, price: 39, stock: 0 },
    ],
  };

  it("preserves variants rather than flattening to one product", () => {
    const c = canonicalFromApifyItem(
      item,
      "https://shopee.com.my/x-i.1.2",
      "shopee",
      "apify_actor",
    );
    expect(c.variants).toHaveLength(2);
    expect(c.variants[0].size).toBe("M");
    expect(c.supplier_price_cents).toBe(3900);
    expect(c.currency).toBe("MYR");
    expect(c.source_product_id).toBe("998877");
    expect(hasProductTruth(c)).toBe(true);
    expect(c.confidence).toBeGreaterThan(0.5);
  });

  it("scores an empty extraction at zero confidence and no truth", () => {
    const c = emptyCanonical("https://shopee.com.my/x-i.1.2", "shopee");
    expect(hasProductTruth(c)).toBe(false);
    expect(scoreConfidence(c)).toBeLessThan(0.2);
  });
});

describe("normalization keeps catalog truth honest", () => {
  it("stores variants as claims and blocks publish on stock", () => {
    const n = normalizeImportedProduct({
      url: "https://shopee.com.my/x-i.1.2",
      title: "Training Tee",
      description: "Breathable training tee for indoor futsal sessions and gym work daily.",
      images: ["https://cdn.example/1.jpg"],
      price_cents: 3900,
      currency: "MYR",
      brand: null,
      product_type: null,
      gtin: null,
      mpn: null,
      variants: [
        {
          size: "M",
          color: "Black",
          sku: "SKU-M",
          price_cents: 3900,
          stock: 3,
          gtin: null,
          mpn: null,
          raw_options: { length: "Tall" },
        },
      ],
      source_product_id: "998877",
      confidence: 0.8,
      extractor: "apify_actor",
    });
    expect(n.variants).toHaveLength(1);
    expect(n.variants[0].stockClaim).toBe(3);
    expect(n.variants[0].rawOptions).toEqual({ length: "Tall" });
    expect(n.sourceProductId).toBe("998877");
    // The supplier figure is a cost, never the ILWIR retail price.
    expect(n.supplierPriceCents).toBe(3900);
    expect(n.publishBlockers.some((b) => /retail price/i.test(b))).toBe(true);
    expect(n.publishBlockers.some((b) => /stock/i.test(b))).toBe(true);
  });
});
