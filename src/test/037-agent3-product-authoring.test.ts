import { describe, expect, it } from "vitest";
import { productSchema, draftPatchSchema } from "@/lib/store-product-schema";
import { evaluatePublishReadiness } from "@/lib/store-product-truth";
import { resolveCapabilities } from "@/lib/product-capabilities";

const core = {
  title: "ILWIR Sustainable Football Jersey",
  slug: "ilwir-sustainable-football-jersey",
  description: "A sustainably made team jersey designed for outdoor training and match days.",
  price_cents: 7900,
  currency: "MYR",
  product_images: [{ url: "https://ilwirsports.app/media/jersey.webp", alt: "Jersey front" }],
};
describe("Spec037 A08 product kinds — shared server write/readiness contract", () => {
  it.each(["physical", "digital_download", "power_up", "external_link"] as const)(
    "accepts kind %s through canonical input schema",
    (product_kind) => {
      const result = productSchema.parse({ ...core, product_kind });
      expect(result.product_kind).toBe(product_kind);
    },
  );
  it("supports priced physical SKUs, verified stock policy, shipping and weight", () => {
    const p = productSchema.parse({
      ...core,
      product_kind: "physical",
      weight_g: 850,
      length_cm: 31,
      width_cm: 24,
      height_cm: 3,
      preorder: false,
    });
    const readiness = evaluatePublishReadiness({
      ...p,
      inventory_policy: "finite",
      product_variants: [{ size: "M", color: "Black", stock: 5, price_cents: 7900 }],
      product_images: core.product_images,
    });
    expect(readiness.ok).toBe(true);
    expect(resolveCapabilities(p.product_kind).needsShipping).toBe(true);
  });
  it("requires a private digital asset or a declared license-code pool", () => {
    const noAsset = evaluatePublishReadiness({ ...core, product_kind: "digital_download" });
    expect(noAsset.reasons).toContain("missing_asset");
    expect(
      evaluatePublishReadiness({
        ...core,
        product_kind: "digital_download",
        metadata: { digital_type: "license_code" },
      }).reasons,
    ).not.toContain("missing_asset");
    expect(
      evaluatePublishReadiness({
        ...core,
        product_kind: "digital_download",
        product_digital_assets: [{ storage_path: "private/downloads/a.zip", is_current: true }],
      }).ok,
    ).toBe(true);
  });
  it("allows free physical or digital offers only through zero-price free billing", () => {
    const freePhysical = {
      ...core,
      billing_model: "free",
      price_cents: 0,
      product_kind: "physical",
      inventory_policy: "finite",
      product_variants: [{ stock: 3, price_cents: 0 }],
    };
    expect(evaluatePublishReadiness(freePhysical).ok).toBe(true);
    expect(evaluatePublishReadiness({ ...freePhysical, price_cents: 100 }).reasons).toContain(
      "free_price_not_zero",
    );
    expect(resolveCapabilities("digital_download", { billing_model: "free" }).needsShipping).toBe(
      false,
    );
  });
  it("external link never enters a shipping or payment checkout", () => {
    const p = productSchema.parse({
      ...core,
      product_kind: "external_link",
      external_url: "https://example.com/shop",
    });
    expect(evaluatePublishReadiness({ ...p, product_images: core.product_images }).ok).toBe(true);
    expect(resolveCapabilities("external_link").needsShipping).toBe(false);
    expect(productSchema.safeParse({ ...p, external_url: "http://unsafe.example/" }).success).toBe(
      false,
    );
  });
  it("MCP draft patch cannot set visibility, ID, or unknown fields", () => {
    expect(draftPatchSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111" }).success).toBe(
      false,
    );
    expect(draftPatchSchema.safeParse({ is_active: true }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ impossible_backend_field: true }).success).toBe(false);
    expect(draftPatchSchema.safeParse({ publish_at: "2026-12-01T00:00:00Z" }).success).toBe(true);
  });
});
