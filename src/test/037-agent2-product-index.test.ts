import { describe, expect, it } from "vitest";
import {
  filterMerchantProducts, formatListedProductPrice, merchantProductVisibility,
  merchantPhysicalInventory, merchantVariantLabel, sortMerchantProducts,
  merchantBulkRailEligible, merchantProductPaymentKind,
} from "@/lib/store/merchant-product-index";

const products = [
  { id: "1", title: "Obsidian Kit", slug: "obsidian-kit", product_kind: "physical", status: "published", is_active: true, archived_at: null, price_cents: 7900, product_variants: [{ sku: "KIT-BLK-01", size: "M", stock: 5, reserved: 2 }, { sku: "KIT-BLK-02", size: "L", stock: 8, reserved: 0 }] },
  { id: "2", title: "Leadership Hoodie", slug: "leadership-hoodie", product_kind: "physical", status: "draft", is_active: false, archived_at: null, price_cents: 5000, product_variants: [{ sku: "HOOD-01", stock: 0, reserved: 0 }] },
  { id: "3", title: "Retired Cap", slug: "retired-cap", product_kind: "physical", status: "published", is_active: false, archived_at: "2026-11-01", price_cents: 3000, product_variants: [] },
  { id: "4", title: "Coming Soon", slug: "coming-soon", product_kind: "physical", status: "scheduled", is_active: false, archived_at: null, price_cents: 6000, product_variants: [] },
  { id: "5", title: "QA License", slug: "qa-license", product_kind: "digital_download", status: "published", is_active: true, is_qa_fixture: true, price_cents: 1000, product_variants: [{ sku: "QA-DIG" }] },
  { id: "6", title: "Hidden Power", slug: "hidden-power", product_kind: "power_up", status: "published", is_active: false, price_cents: 2400, product_variants: [] },
];

describe("Spec037 A07 product index", () => {
  it("searches all server-returned SKUs, sizes and types", () => {
    expect(filterMerchantProducts(products, "kit-blk-02", "all").map((p) => p.id)).toEqual(["1"]);
    expect(filterMerchantProducts(products, "HOOdie", "all").map((p) => p.id)).toEqual(["2"]);
    expect(filterMerchantProducts(products, "coming-soon", "all").map((p) => p.id)).toEqual(["4"]);
    expect(filterMerchantProducts(products, "power_up", "all").map((p) => p.id)).toEqual(["6"]);
    expect(merchantVariantLabel(products[0].product_variants[1])).toContain("KIT-BLK-02 · L");
  });

  it("separates public, scheduled, inactive and private QA without leaking QA into live", () => {
    expect(filterMerchantProducts(products, "", "published").map((p) => p.id)).toEqual(["1"]);
    expect(filterMerchantProducts(products, "", "draft").map((p) => p.id)).toEqual(["2"]);
    expect(filterMerchantProducts(products, "", "scheduled").map((p) => p.id)).toEqual(["4"]);
    expect(filterMerchantProducts(products, "", "archived").map((p) => p.id)).toEqual(["3"]);
    expect(filterMerchantProducts(products, "", "qa").map((p) => p.id)).toEqual(["5"]);
    expect(filterMerchantProducts(products, "", "inactive").map((p) => p.id)).toEqual(["6"]);
    expect(merchantProductVisibility({ status: "published", is_active: true, catalog_visible: false })).toBe("inactive");
    expect(merchantProductVisibility({ title: "[QA] Test License", status: "published", is_active: true })).toBe("qa");
    expect(merchantBulkRailEligible({ slug: "qa-private-test", status: "published", is_active: true })).toBe(false);
    expect(merchantProductVisibility({ status: "published" })).not.toBe("published");
  });

  it("filters by actual kind independently of publication", () => {
    expect(filterMerchantProducts(products, "", "all", "digital_download").map((p) => p.id)).toEqual(["5"]);
    expect(filterMerchantProducts(products, "", "published", "digital_download")).toEqual([]);
  });

  it("uses only validated physical variant readings for inventory snapshots", () => {
    expect(merchantPhysicalInventory(products[0])).toEqual({ onHand: 13, reserved: 2, availableSnapshot: 11 });
    expect(merchantPhysicalInventory(products[4])).toBeNull();
    expect(merchantPhysicalInventory({ product_kind: "physical", product_variants: [{ sku: "X", stock: 3 }] })).toBeNull();
    expect(merchantPhysicalInventory({ product_kind: "physical", product_variants: [{ stock: 3, reserved: 4 }] })).toBeNull();
    expect(merchantPhysicalInventory({ product_kind: "physical", product_variants: [{ stock: 10000000000000000, reserved: 0 }] })).toBeNull();
    expect(merchantPhysicalInventory({ product_kind: "physical", product_variants: [] })).toBeNull();
  });

  it("refuses merchant bulk payment-rail changes for QA/draft/archived/unpublished", () => {
    expect(products.filter(merchantBulkRailEligible).map((p) => p.id)).toEqual(["1"]);
  });

  it("sorts the returned listed values stably, unknown prices last", () => {
    expect(sortMerchantProducts(products, "price-low").map((p) => p.id)).toEqual(["5","6","3","2","4","1"]);
    expect(sortMerchantProducts([{ id: "unknown", price_cents: null }, ...products], "price-low").at(-1)?.id).toBe("unknown");
    expect(sortMerchantProducts(products, "title")[0]?.id).toBe("4");
    expect(sortMerchantProducts(products, "newest")).toEqual(products);
  });

  it("formats listed prices without inventing an amount or currency", () => {
    expect(formatListedProductPrice(7900, "MYR")).toMatch(/79\.00/);
    expect(formatListedProductPrice(0, "MYR")).toMatch(/0\.00/);
    expect(formatListedProductPrice(null, "MYR")).toBe("Price unavailable");
    expect(formatListedProductPrice(7900, null)).toBe("Currency unavailable");
    expect(formatListedProductPrice(Number.NaN, "MYR")).toBe("Price unavailable");
    expect(formatListedProductPrice(-1, "MYR")).toBe("Price unavailable");
  });

  it("does not mutate source products while filtering and sorting", () => {
    const before = JSON.stringify(products);
    sortMerchantProducts(filterMerchantProducts(products, "hood", "draft"), "price-high");
    expect(JSON.stringify(products)).toBe(before);
  });
});

describe("R87 payment classification from complete catalog prices", () => {
  const free = {
    product_kind: "digital_download", billing_model: "free", price_cents: 0,
    product_variants: [{price_cents: 0}], product_packages: [],
  };
  it("classifies an explicit, fully verified zero-price product without gateway readiness", () => {
    expect(merchantProductPaymentKind(free)).toBe("free");
    expect(merchantProductPaymentKind({...free, product_kind:"physical"})).toBe("free");
  });
  it("does not infer free from a zero base price, partial prices or a contradictory billing model", () => {
    for (const product of [
      {...free, billing_model:"one_time"},
      {...free, product_packages:undefined},
      {...free, product_variants:[{price_cents:null}]},
      {...free, product_packages:[{price_cents:100}]},
      {...free, product_variants:[{price_cents:100}]},
      {...free, product_kind:"power_up"},
      {...free, delivery_method:"account_unlock"},
    ]) expect(merchantProductPaymentKind(product)).toBe("unknown");
  });
  it("identifies paid prices in variants and packages, and external links separately", () => {
    expect(merchantProductPaymentKind({...free,billing_model:"one_time",price_cents:100})).toBe("paid");
    expect(merchantProductPaymentKind({...free,billing_model:"one_time",product_packages:[{price_cents:100}]})).toBe("paid");
    expect(merchantProductPaymentKind({...free,billing_model:"one_time",product_variants:[{price_cents:100}]})).toBe("paid");
    expect(merchantProductPaymentKind({...free,product_kind:"external_link"})).toBe("external");
  });
});
