import { describe, expect, it } from "vitest";
import { summarizeMerchantProduct } from "@/lib/store-catalog-summary";
const productId = "11111111-1111-4111-8111-111111111111";
const variantId = "22222222-2222-4222-8222-222222222222";
const imageId = "33333333-3333-4333-8333-333333333333";
const base = {
  id: productId,
  title: "ILWIR Obsidian Jersey",
  slug: "ilwir-obsidian-jersey",
  product_kind: "physical",
  price_cents: 7900,
  currency: "MYR",
  is_active: true,
  status: "published",
  catalog_visible: true,
  archived_at: null,
  publish_at: null,
  draft_of: null,
  collection_id: null,
  weight_g: 850,
  product_variants: [
    { id: variantId, sku: "ILW-1", size: "M", color: "Black", stock: 7, reserved: 2 },
  ],
  product_images: [{ id: imageId, url: "https://ilwirsports.app/img.jpg", alt: "Front" }],
  metadata: { supplier_price_cents: 100, privateLicenseKey: "NEVER_EXPORT", foo: "bar" },
};
describe("Spec037 A08 typed safe admin catalogue summaries", () => {
  it("uses only local variant stock minus reservations, not supplier claims", () => {
    const r = summarizeMerchantProduct(base);
    expect(r.verified_available_units).toBe(5);
    expect(r.inventory_confidence).toBe("verified_local");
    expect(r.variants_count).toBe(1);
    expect(r.skus_count).toBe(1);
    expect(r.weight_g).toBe(850);
    expect(r.merchandise_category).toBeNull();
    const jersey = summarizeMerchantProduct({ ...base, metadata: { category: "Jerseys" } });
    expect(jersey.merchandise_category).toBe("jersey");
    expect(JSON.stringify(r)).not.toContain("NEVER_EXPORT");
    expect(JSON.stringify(r)).not.toContain("supplier_price_cents");
  });
  it("never represents draft or archived as public", () => {
    expect(summarizeMerchantProduct({ ...base, status: "draft" }).visible_to_public).toBe(false);
    expect(summarizeMerchantProduct({ ...base, draft_of: productId }).visible_to_public).toBe(
      false,
    );
    expect(
      summarizeMerchantProduct({ ...base, archived_at: new Date(0).toISOString() }).status,
    ).toBe("archived");
  });
  it("reports scheduled status for a future publish_at and hides it", () => {
    const scheduled = summarizeMerchantProduct({
      ...base,
      is_active: false,
      status: "scheduled",
      publish_at: "2099-12-31T00:00:00Z",
    });
    expect(scheduled.status).toBe("scheduled");
    expect(scheduled.visible_to_public).toBe(false);
  });
  it("reports unknown local stock when a reservation field is missing", () => {
    const r = summarizeMerchantProduct({
      ...base,
      product_variants: [{ ...base.product_variants[0], reserved: null }],
    });
    expect(r.inventory_confidence).toBe("unknown");
    expect(r.verified_available_units).toBeNull();
  });
  it("handles digital download and free without fictitious stock", () => {
    const r = summarizeMerchantProduct({
      ...base,
      product_kind: "digital_download",
      price_cents: 0,
      billing_model: "free",
      product_variants: [],
      download_limit: 3,
    });
    expect(r.capability_supported).toBe(true);
    expect(r.delivery_method).toBe("download");
    expect(r.verified_available_units).toBeNull();
    expect(r.inventory_confidence).toBe("not_stock_gated");
    expect(r.billing_model).toBe("free");
    expect(r.download_limit).toBe(3);
  });
  it("includes power-up fulfilment without shipping or stock confidence", () => {
    const r = summarizeMerchantProduct({ ...base, product_kind: "power_up" });
    expect(r.capability_supported).toBe(true);
    expect(r.delivery_method).not.toBe("shipping");
    expect(r.inventory_confidence).toBe("not_stock_gated");
  });
  it("reports external affiliate link but never exposes raw metadata", () => {
    const r = summarizeMerchantProduct({
      ...base,
      product_kind: "external_link",
      external_url: "https://example.com/product/sku",
    });
    expect(r.has_external_link).toBe(true);
    expect(r.delivery_method).toBe("none");
  });
  it("counts gallery alt omissions and video readiness flags", () => {
    const r = summarizeMerchantProduct({
      ...base,
      video_url: "https://ilwirsports.app/demo.mp4",
      product_images: [{ ...base.product_images[0], alt: null }],
    });
    expect(r.has_video).toBe(true);
    expect(r.image_alt_missing_count).toBe(1);
  });
  it("rejects malformed source values instead of inventing retail price", () => {
    expect(() => summarizeMerchantProduct({ ...base, price_cents: -10 })).toThrow();
    expect(() => summarizeMerchantProduct({ ...base, product_kind: "unknown" })).toThrow();
  });
});
