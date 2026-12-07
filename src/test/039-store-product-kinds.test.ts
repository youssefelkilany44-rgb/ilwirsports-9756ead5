/**
 * Store future-proof Phase 2 — named product kinds mapped to atoms.
 *
 * The 2026-12-07 store audit (gap #2) found only four product kinds existed
 * while the capability atoms underneath already supported more. This pins the
 * four new named kinds (bundle, preorder, service_event, gift_card): their
 * default atom sets, the full-resolver path for rows that declare nothing,
 * refusal behaviour (subscription billing, unknown atoms, contradictory
 * overrides) and the create contract accepting them.
 *
 * `subscription` is deliberately NOT a kind: the resolver refuses
 * subscription billing for catalogue kinds by design.
 */
import { describe, expect, it } from "vitest";
import {
  isCatalogueKind,
  resolveCapabilities,
  resolveProductCapabilities,
} from "@/lib/product-capabilities";
import {
  CONTRACT_KINDS,
  PRODUCT_KIND_REQUIREMENTS,
  contractToProductFields,
  parseProductCreateInput,
} from "@/lib/store/product-contract";

describe("Phase 2 kinds — membership", () => {
  it("recognises the four new kinds", () => {
    for (const k of ["bundle", "preorder", "service_event", "gift_card"]) {
      expect(isCatalogueKind(k)).toBe(true);
    }
    expect(isCatalogueKind("subscription")).toBe(false);
  });

  it("the contract lists them with requirement text", () => {
    for (const k of ["bundle", "preorder", "service_event", "gift_card"] as const) {
      expect(CONTRACT_KINDS).toContain(k);
      expect(PRODUCT_KIND_REQUIREMENTS[k].length).toBeGreaterThan(10);
    }
  });
});

describe("Phase 2 kinds — default atom sets", () => {
  it("bundle: bundle fulfilment, finite stock, ships, one_time", () => {
    expect(resolveCapabilities("bundle")).toMatchObject({
      supported: true,
      refused: false,
      fulfillmentType: "bundle",
      inventoryPolicy: "finite",
      deliveryMethod: "shipping",
      billingModel: "one_time",
      paymentPolicy: "external_provider",
      needsStockGate: true,
      needsShipping: true,
      catalogBypass: false,
    });
  });

  it("preorder: physical fulfilment, preorder inventory (no stock gate), ships", () => {
    expect(resolveCapabilities("preorder")).toMatchObject({
      supported: true,
      refused: false,
      fulfillmentType: "physical",
      inventoryPolicy: "preorder",
      deliveryMethod: "shipping",
      billingModel: "one_time",
      needsStockGate: false,
      needsShipping: true,
      catalogBypass: false,
    });
  });

  it("service_event: service fulfilment, event access, no shipping, no stock", () => {
    expect(resolveCapabilities("service_event")).toMatchObject({
      supported: true,
      refused: false,
      fulfillmentType: "service",
      inventoryPolicy: "none",
      deliveryMethod: "event_access",
      billingModel: "one_time",
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: false,
    });
  });

  it("gift_card: entitlement fulfilment, account unlock, no shipping, no stock", () => {
    expect(resolveCapabilities("gift_card")).toMatchObject({
      supported: true,
      refused: false,
      fulfillmentType: "entitlement",
      inventoryPolicy: "none",
      deliveryMethod: "account_unlock",
      billingModel: "one_time",
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: true,
    });
  });

  it("a row with only product_kind (no declared atoms) resolves through the full path", () => {
    // Same entry point the cart/quote callers use for stored rows.
    const caps = resolveProductCapabilities({ product_kind: "gift_card" });
    expect(caps).toMatchObject({
      supported: true,
      refused: false,
      fulfillmentType: "entitlement",
      deliveryMethod: "account_unlock",
    });
  });
});

describe("Phase 2 kinds — refusals stay refusals", () => {
  it("subscription billing is refused on a new kind, not silently defaulted", () => {
    const caps = resolveCapabilities("service_event", { billing_model: "subscription" });
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("billing_model_subscription_not_supported");
  });

  it("an unknown atom value is refused by name", () => {
    const caps = resolveCapabilities("bundle", { delivery_method: "teleport" });
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("unknown_capability_atom:delivery_method");
  });

  it("a contradictory override is refused (gift_card cannot ship)", () => {
    const caps = resolveCapabilities("gift_card", { delivery_method: "shipping" });
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("contradictory_capability_combination");
  });

  it("a fulfilment atom outside the kind's allowed set is refused", () => {
    const caps = resolveCapabilities("service_event", { fulfillment_type: "physical" });
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("contradictory_capability_combination");
  });
});

describe("Phase 2 kinds — create contract", () => {
  it("parses each new kind as one_time with a price", () => {
    for (const product_kind of ["bundle", "preorder", "service_event", "gift_card"]) {
      const result = parseProductCreateInput({ title: "Item", product_kind, price_cents: 4900 });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.product_kind).toBe(product_kind);
        expect(result.value.billing_model).toBe("one_time");
      }
    }
  });

  it("persists the kind through contractToProductFields", () => {
    const result = parseProductCreateInput({
      title: "Pass",
      product_kind: "service_event",
      price_cents: 1500,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(contractToProductFields(result.value)).toMatchObject({
        product_kind: "service_event",
        price_cents: 1500,
      });
    }
  });

  it("stays strict: external_url is not a field of a bundle", () => {
    const result = parseProductCreateInput({
      title: "Set",
      product_kind: "bundle",
      price_cents: 9900,
      external_url: "https://partner.example.com/item",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        field: "external_url",
        message: "external_url is not a field of this product kind",
      });
    }
  });

  it("an unknown kind is still refused on product_kind", () => {
    const result = parseProductCreateInput({
      title: "X",
      product_kind: "subscription",
      price_cents: 100,
    });
    expect(result.ok).toBe(false);
  });
});
