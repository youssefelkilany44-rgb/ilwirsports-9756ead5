/**
 * BEHAVIOUR test for the storefront mapper — not a source-text assertion.
 *
 * WHY THIS FILE EXISTS
 *
 * `normalizeProduct` rebuilds each variant field by field, so any field it does
 * not explicitly name is silently DROPPED. That failure mode has now bitten this
 * codebase twice:
 *
 *   1. It dropped `badges` / `total_stock`, killing the whole
 *      low_stock / best_seller / sale / new badge system on the grid. There is a
 *      comment in the mapper saying so.
 *   2. It dropped `available`, which made the sellable-units availability fix
 *      INERT on every client surface (grid buyability, PDP purchasability,
 *      "Only N left", auto-apply-size) while the server halves still used
 *      sellable units — so the storefront and the server would have contradicted
 *      each other in production.
 *
 * The first attempt at guarding this asserted on the SOURCE TEXT
 * (`expect(src).toMatch(/available: typeof v.available === "number"/)`). That is
 * a change-detector, not a test: it passes for
 * `available: typeof v.available === "number" ? v.available : 0` — which is
 * WRONG, because a missing `available` would then be reported as 0 ("sold out")
 * instead of falling back to `stock`. It would also pass if the field were
 * renamed and the mapper still dropped the value.
 *
 * So this file calls the real function and asserts on the real output.
 */
import { describe, expect, it } from "vitest";
import { normalizeProduct } from "@/components/store/useStorefrontData";
import { availableUnits, isVariantPurchasable } from "@/lib/store-availability";
import { OBSIDIAN_INPUT_PRESET } from "@/lib/product-personalization";

const product = (variants: any[]) => ({
  id: "p1",
  slug: "match-kit",
  title: "Match Kit",
  price_cents: 12000,
  currency: "MYR",
  product_kind: "physical",
  product_variants: variants,
});

describe("normalizeProduct — variant fields survive the mapper", () => {
  it.each([null, undefined, Number.NaN, Number.POSITIVE_INFINITY])(
    "composes unknown availability %s with stock=3 into three purchasable units",
    (available) => {
      const out = normalizeProduct(product([{ id: "v1", stock: 3, available }]));
      const variant = out.product_variants![0];
      expect(availableUnits(variant)).toBe(3);
      expect(isVariantPurchasable(variant)).toBe(true);
    },
  );

  it("does not erase authoritative zero availability during composition", () => {
    const out = normalizeProduct(product([{ id: "v1", stock: 3, available: 0 }]));
    const variant = out.product_variants![0];
    expect(availableUnits(variant)).toBe(0);
    expect(isVariantPurchasable(variant)).toBe(false);
  });
  it("carries `available` through unchanged", () => {
    const out: any = normalizeProduct(
      product([{ id: "v1", size: "M", stock: 10, available: 7 }]),
    );
    expect(out.product_variants[0].available).toBe(7);
  });

  it("preserves a ZERO `available` as 0, not as a missing value", () => {
    // 0 is a real answer ("fully reserved") and must not be confused with
    // "no reading". A `?? 0`-style default in the mapper would erase the
    // distinction the availability module depends on.
    const out: any = normalizeProduct(
      product([{ id: "v1", size: "M", stock: 3, available: 0 }]),
    );
    expect(out.product_variants[0].available).toBe(0);
  });

  it("maps an ABSENT `available` to null, so the fallback to stock stays reachable", () => {
    // Before migration 20260914050000 the column does not exist. Mapping it to
    // 0 would make every variant read as sold out; mapping it to null lets
    // availableUnits() fall back to `stock`, which is the previous behaviour.
    const out: any = normalizeProduct(product([{ id: "v1", size: "M", stock: 3 }]));
    expect(out.product_variants[0].available).toBeNull();
    expect(out.product_variants[0].stock).toBe(3);
  });

  it("does not invent a number from a non-numeric `available`", () => {
    const out: any = normalizeProduct(
      product([{ id: "v1", stock: 4, available: "7" as unknown as number }]),
    );
    expect(out.product_variants[0].available).toBeNull();
  });

  it("still carries the fields it already carried", () => {
    // Guards against a future edit fixing one field by dropping another — the
    // exact shape of both previous incidents.
    const out: any = normalizeProduct(
      product([{ id: "v1", size: "L", color: "black", stock: 2, available: 1, sku: "SKU1" }]),
    );
    const v = out.product_variants[0];
    expect(v.id).toBe("v1");
    expect(v.size).toBe("L");
    expect(v.color).toBe("black");
    expect(v.stock).toBe(2);
    expect(v.sku).toBe("SKU1");
  });

  it("keeps the badge fields the mapper once dropped", () => {
    const out: any = normalizeProduct({
      ...product([{ id: "v1", stock: 1 }]),
      badges: ["low_stock"],
      total_stock: 1,
    });
    expect(out.badges).toEqual(["low_stock"]);
    expect(out.total_stock).toBe(1);
  });

  it("preserves a published customer-input contract instead of silently making it optional", () => {
    const config = { ...OBSIDIAN_INPUT_PRESET, revision: "b7c1737c-de21-4f24-8617-069adac2a002" };
    const out = normalizeProduct({ ...product([{ id: "v1", stock: 2 }]), customer_input_schema: config });
    expect(out.customer_input_schema).toEqual(config);
    expect(() => normalizeProduct({ ...product([]), customer_input_schema: { enabled: true } })).toThrow();
  });

  it("preserves merchant-authored pillars, FAQ, image IDs and alt text for PDP sections", () => {
    const pillars = { iman: "Learn with sincere intention" };
    const faq = [{ question: "What format?", answer: "PDF" }];
    const images = [{ id: "image-1", url: "/cover.webp", alt: "Dua book cover", position: 1 }];
    const out = normalizeProduct({ ...product([]), pillars, faq, product_images: images });
    expect(out.pillars).toEqual(pillars);
    expect(out.faq).toEqual(faq);
    expect(out.product_images).toEqual(images);
  });

  it("handles a product with no variants without throwing", () => {
    const out: any = normalizeProduct({ id: "p2", slug: "x", title: "X", price_cents: 1 });
    expect(out.product_variants).toEqual([]);
  });
});
