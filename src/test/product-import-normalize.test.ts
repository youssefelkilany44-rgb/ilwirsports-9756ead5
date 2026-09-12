/**
 * Lane A — importer normalization contract.
 *
 * The whole night hinges on one promise: a URL becomes a DRAFT through the
 * same code path whether the admin pastes it or a connector calls it, and
 * that path can never invent catalog truth, never copy a competitor
 * trademark into the listing, and never throw on a hostile payload.
 */
import { describe, it, expect } from "vitest";
import { productSchema } from "@/lib/store-product-schema";
import {
  detectImportProvider,
  stripBrandClaim,
  normalizeImportedProduct,
  buildImportDraftRow,
  type RawImportPayload,
} from "@/lib/product-import-normalize";

const NOW = new Date("2026-09-07T06:00:00Z");

const raw = (over: Partial<RawImportPayload> = {}): RawImportPayload => ({
  url: "https://shopee.com.my/Signal-Jersey-Red-i.123.456",
  title: "AcmePro Signal Jersey Red — Free Shipping!!!",
  description:
    "The AcmePro Signal Jersey is a breathable match-day shirt with moisture control and reinforced stitching for weekly training.",
  images: ["https://example.com/a.jpg", "https://example.com/b.jpg"],
  price_cents: 5900,
  currency: "myr",
  brand: "AcmePro",
  product_type: "Jersey",
  gtin: "9551234567890",
  mpn: "AP-SIG-RED",
  ...over,
});

describe("detectImportProvider", () => {
  it("names the marketplace from the host", () => {
    expect(detectImportProvider("https://www.aliexpress.com/item/1.html")).toBe("aliexpress");
    expect(detectImportProvider("https://shopee.com.my/x")).toBe("shopee");
    expect(detectImportProvider("https://www.amazon.sg/x")).toBe("amazon");
    expect(detectImportProvider("https://www.tiktok.com/x")).toBe("tiktok");
    expect(detectImportProvider("https://ilwirsports.app/product/x")).toBe("generic");
  });

  it("never throws — garbage in, generic out (negative control)", () => {
    expect(detectImportProvider("not a url")).toBe("generic");
    expect(detectImportProvider("")).toBe("generic");
  });
});

describe("stripBrandClaim", () => {
  it("removes the supplier trademark from copy and says so", () => {
    const out = stripBrandClaim("AcmePro Signal Jersey", "AcmePro");
    expect(out.text).not.toMatch(/acmepro/i);
    expect(out.text).toMatch(/Signal Jersey/);
    expect(out.removed).toBe(true);
  });

  it("leaves copy without the claim untouched (negative control)", () => {
    const out = stripBrandClaim("Signal Jersey", "AcmePro");
    expect(out.text).toBe("Signal Jersey");
    expect(out.removed).toBe(false);
  });
});

describe("normalizeImportedProduct", () => {
  it("keeps proven facts, flags everything a human must confirm", () => {
    const n = normalizeImportedProduct(raw(), NOW);
    expect(n.provider).toBe("shopee");
    expect(n.supplierPriceCents).toBe(5900);
    expect(n.currency).toBe("MYR");
    expect(n.images).toHaveLength(2);
    // The trademark is OUT of the listing and IN provenance only.
    expect(n.title).not.toMatch(/acmepro/i);
    expect(n.description ?? "").not.toMatch(/acmepro/i);
    expect(n.brandClaim).toBe("AcmePro");
    expect(n.brandClaimRemoved).toBe(true);
    expect(n.needsReview).toBe(true);
  });

  it("never invents stock, retail price, or identifiers", () => {
    const n = normalizeImportedProduct(raw(), NOW);
    const row = buildImportDraftRow(n, "abc123");
    expect(row.price_cents).toBe(0);
    expect(row.price_cents).not.toBe(n.supplierPriceCents);
    expect(row.is_active).toBe(false);
    expect("stock" in row).toBe(false);
    expect(n.publishBlockers.length).toBeGreaterThan(0);
    expect(n.publishBlockers.some((b) => /retail price/i.test(b))).toBe(true);
    expect(n.publishBlockers.some((b) => /variant/i.test(b))).toBe(true);
  });

  it("constrains currency to the allow-list instead of storing it raw", () => {
    const n = normalizeImportedProduct(raw({ currency: "MRM" }), NOW);
    expect(n.currency).toBe("MYR");
    expect(n.currencyNeedsReview).toBe(true);
    expect(n.publishBlockers.some((b) => /currency/i.test(b))).toBe(true);
  });

  it("drops malformed identifiers instead of persisting them", () => {
    const n = normalizeImportedProduct(raw({ gtin: "ABC", mpn: "  " }), NOW);
    expect(n.gtin).toBeNull();
    expect(n.mpn).toBeNull();
  });

  it("keeps a format-valid GTIN only as a flagged claim", () => {
    const n = normalizeImportedProduct(raw(), NOW);
    expect(n.gtin).toBe("9551234567890");
    expect(n.identifiersNeedReview).toBe(true);
  });

  it("degrades to an honest placeholder, never an exception, on empty input", () => {
    const n = normalizeImportedProduct(
      raw({ title: null, description: null, images: [], price_cents: null }),
      NOW,
    );
    expect(n.title).toContain("Untitled import");
    expect(n.titleNeedsReview).toBe(true);
    expect(n.fieldReview.title).toBe(true);
    expect(n.description).toBeNull();
    expect(n.supplierPriceCents).toBeNull();
    expect(n.publishBlockers.some((b) => /image/i.test(b))).toBe(true);
    expect(n.publishBlockers.some((b) => /variant/i.test(b))).toBe(true);
  });

  it("rejects non-positive supplier prices instead of trusting them", () => {
    expect(normalizeImportedProduct(raw({ price_cents: 0 }), NOW).supplierPriceCents).toBeNull();
    expect(normalizeImportedProduct(raw({ price_cents: -5 }), NOW).supplierPriceCents).toBeNull();
  });
});

describe("buildImportDraftRow", () => {
  it("builds a draft-shaped, productSchema-compatible row", () => {
    const row = buildImportDraftRow(normalizeImportedProduct(raw(), NOW), "abc123");
    expect(productSchema.safeParse(row).success).toBe(true);
    expect(row.slug).toMatch(/^[a-z0-9-]+-import-abc123$/);
    expect(row.is_active).toBe(false);
    expect(row.price_cents).toBe(0);
    const provenance = (row.metadata.import ?? {}) as Record<string, unknown>;
    expect(provenance.source_url).toBe(raw().url);
    expect(provenance.provider).toBe("shopee");
    expect(provenance.needs_review).toBe(true);
    expect(provenance.brand_claim).toBe("AcmePro");
    expect(provenance.supplier_price_cents).toBe(5900);
  });

  it("sanitizes the suffix so the slug grammar always holds", () => {
    const row = buildImportDraftRow(normalizeImportedProduct(raw(), NOW), "!! BAD SUFFIX !!");
    expect(row.slug).toMatch(/^[a-z0-9-]+$/);
  });
  it("retains uniqueness suffixes for long imported titles", () => {
    const n = normalizeImportedProduct(raw({ title: "Training Jersey ".repeat(20) }), NOW);
    const a = buildImportDraftRow(n, "aaaaaaaa");
    const b = buildImportDraftRow(n, "bbbbbbbb");
    expect(a.slug.length).toBeLessThanOrEqual(120);
    expect(a.slug).toMatch(/-import-aaaaaaaa$/);
    expect(a.slug).not.toBe(b.slug);
  });
  it("keeps a schema-valid placeholder when the brand was the entire title", () => {
    const n = normalizeImportedProduct(raw({ title: "AcmePro" }), NOW);
    expect(n.title).toContain("Untitled import");
    expect(productSchema.safeParse(buildImportDraftRow(n, "aabbccdd")).success).toBe(true);
  });
});
