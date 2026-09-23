/**
 * Spec 014 T-014-030 — capability atoms (FR-220..FR-222, SC-209).
 *
 * FD-3 names eleven combinations the capability model must be able to express.
 * This file pins all eleven, plus:
 *   - the LEGACY snapshot (rows declaring no capability columns must resolve
 *     byte-identically to before — the task's explicit snapshot requirement),
 *   - FR-222's refusal behaviour for unknown / unstated atoms,
 *   - FR-222's named negative control (a digital_download may NEVER resolve
 *     requires_shipping: true).
 */
import { describe, expect, it } from "vitest";
import {
  resolveProductCapabilities,
  FULFILLMENT_TYPES,
  BILLING_MODELS,
  INVENTORY_POLICIES,
  DELIVERY_METHODS,
  PAYMENT_POLICIES,
} from "@/lib/product-capabilities";

describe("T-014-030 legacy snapshot — rows declaring no capability columns", () => {
  // Pinned so a future edit cannot silently change legacy behaviour.
  const LEGACY = [
    { input: { product_kind: "physical", preorder: false }, expect: { supported: true, needsStockGate: true, needsShipping: true, catalogBypass: false } },
    { input: { product_kind: "physical", preorder: true }, expect: { supported: true, needsStockGate: false, needsShipping: true, catalogBypass: false } },
    { input: { product_kind: "power_up", preorder: false }, expect: { supported: true, needsStockGate: false, needsShipping: false, catalogBypass: true } },
    { input: { product_kind: null }, expect: { supported: false, needsStockGate: false, needsShipping: false, catalogBypass: false } },
    { input: { product_kind: "unknown_kind" }, expect: { supported: false, needsStockGate: false, needsShipping: false, catalogBypass: false } },
    { input: null, expect: { supported: false, needsStockGate: false, needsShipping: false, catalogBypass: false } },
    { input: undefined, expect: { supported: false, needsStockGate: false, needsShipping: false, catalogBypass: false } },
  ];

  for (const { input, expect: want } of LEGACY) {
    it(`legacy ${JSON.stringify(input)}`, () => {
      const got = resolveProductCapabilities(input as never);
      expect({
        supported: got.supported,
        needsStockGate: got.needsStockGate,
        needsShipping: got.needsShipping,
        catalogBypass: got.catalogBypass,
      }).toEqual(want);
      // Legacy rows are byte-identical to the pre-014 resolver: they expose
      // EXACTLY the original four keys. `refused` is deliberately ABSENT
      // (undefined), not `false` — that absence IS the snapshot guarantee, so
      // asserting `false` here would be asserting the wrong contract.
      expect(got.refused).toBeUndefined();
      expect(got.refusalReason).toBeUndefined();
      expect(got.billingModel).toBeUndefined();
      expect(got.fulfillmentType).toBeUndefined();
    });
  }

  it("the null-kind `supported: false` behaviour is deliberate and preserved", () => {
    // Each caller keeps its own legacy branch for null kind — do not "fix" this.
    expect(resolveProductCapabilities({ product_kind: null }).supported).toBe(false);
  });
});

describe("T-014-030 the eleven FD-3 combinations", () => {
  const CASES: Array<{ name: string; input: Record<string, unknown>; want: Record<string, unknown> }> = [
    {
      name: "physical + finite + one_time",
      input: { fulfillment_type: "physical", inventory_policy: "finite", delivery_method: "shipping", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: true, needsShipping: true, catalogBypass: false },
    },
    {
      name: "physical + preorder + one_time",
      input: { fulfillment_type: "physical", inventory_policy: "preorder", delivery_method: "shipping", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: true, catalogBypass: false },
    },
    {
      name: "physical + unlimited",
      input: { fulfillment_type: "physical", inventory_policy: "unlimited", delivery_method: "shipping", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: true, catalogBypass: false },
    },
    {
      name: "digital-download + paid",
      input: { fulfillment_type: "digital", inventory_policy: "none", delivery_method: "download", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: false, catalogBypass: false },
    },
    {
      name: "digital-download + free",
      input: { fulfillment_type: "digital", inventory_policy: "none", delivery_method: "download", billing_model: "free", payment_policy: "none" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: false, catalogBypass: false },
    },
    {
      name: "account-entitlement + paid",
      input: { fulfillment_type: "entitlement", inventory_policy: "none", delivery_method: "account_unlock", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: false, catalogBypass: true },
    },
    {
      name: "account-entitlement + free",
      input: { fulfillment_type: "entitlement", inventory_policy: "none", delivery_method: "account_unlock", billing_model: "free", payment_policy: "none" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: false, catalogBypass: true },
    },
    {
      name: "membership / subscription",
      input: { fulfillment_type: "entitlement", inventory_policy: "unlimited", delivery_method: "account_unlock", billing_model: "subscription", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: false, needsShipping: false, catalogBypass: true },
    },
    {
      name: "event access",
      input: { fulfillment_type: "entitlement", inventory_policy: "finite", delivery_method: "event_access", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: true, needsShipping: false, catalogBypass: true },
    },
    {
      name: "bundle",
      input: { fulfillment_type: "bundle", inventory_policy: "finite", delivery_method: "shipping", billing_model: "one_time", payment_policy: "external_provider" },
      want: { supported: true, refused: false, needsStockGate: true, needsShipping: true, catalogBypass: false },
    },
    {
      name: "power-up (legacy kind, no capability columns)",
      input: { product_kind: "power_up" },
      // A legacy row carries no `refused` key at all — asserted separately in
      // the legacy snapshot block, so it is omitted here deliberately.
      want: { supported: true, needsStockGate: false, needsShipping: false, catalogBypass: true },
    },
  ];

  it("covers exactly eleven combinations", () => {
    expect(CASES).toHaveLength(11);
  });

  for (const c of CASES) {
    it(c.name, () => {
      const got = resolveProductCapabilities(c.input as never);
      for (const [k, v] of Object.entries(c.want)) {
        expect({ [k]: (got as Record<string, unknown>)[k] }).toEqual({ [k]: v });
      }
    });
  }
});

describe("T-014-030 FR-222 refusals — never a silent default", () => {
  it("an unknown atom value refuses explicitly", () => {
    const got = resolveProductCapabilities({
      fulfillment_type: "physical",
      delivery_method: "teleport",
    });
    expect(got.refused).toBe(true);
    expect(got.supported).toBe(false);
    expect(got.refusalReason).toContain("unknown_capability_atom");
    expect(got.refusalReason).toContain("delivery_method");
  });

  it("an unknown fulfillment_type refuses", () => {
    const got = resolveProductCapabilities({ fulfillment_type: "quantum" });
    expect(got.refused).toBe(true);
    expect(got.fulfillmentType).toBe("indeterminate");
  });

  it("a declared row with NO fulfillment_type refuses as indeterminate", () => {
    const got = resolveProductCapabilities({ billing_model: "one_time" });
    expect(got.refused).toBe(true);
    expect(got.refusalReason).toBe("missing_fulfillment_type");
  });

  it("an unstated optional atom reports indeterminate, not a guessed value", () => {
    const got = resolveProductCapabilities({ fulfillment_type: "physical" });
    expect(got.supported).toBe(true);
    expect(got.billingModel).toBe("indeterminate");
    expect(got.paymentPolicy).toBe("indeterminate");
  });

  it("NEGATIVE CONTROL: a digital_download NEVER resolves requires_shipping", () => {
    const got = resolveProductCapabilities({
      fulfillment_type: "digital",
      delivery_method: "shipping", // contradictory declaration
    });
    expect(got.needsShipping).toBe(false);
    expect(got.refused).toBe(true);
    expect(got.refusalReason).toBe("contradictory_capability_combination");
  });

  it("NEGATIVE CONTROL: an entitlement NEVER resolves requires_shipping", () => {
    const got = resolveProductCapabilities({
      fulfillment_type: "entitlement",
      delivery_method: "shipping",
    });
    expect(got.needsShipping).toBe(false);
    expect(got.refused).toBe(true);
  });
});

describe("T-014-030 atom sets are closed", () => {
  it("declares the exact atom sets FR-221 names", () => {
    expect([...FULFILLMENT_TYPES]).toEqual(["physical", "digital", "service", "entitlement", "bundle", "none"]);
    expect([...BILLING_MODELS]).toEqual(["free", "one_time", "subscription"]);
    expect([...INVENTORY_POLICIES]).toEqual(["finite", "preorder", "unlimited", "none"]);
    expect([...DELIVERY_METHODS]).toEqual(["shipping", "download", "account_unlock", "event_access", "none"]);
    expect([...PAYMENT_POLICIES]).toEqual(["external_provider", "apple_iap", "google_play", "none"]);
  });

  it("inventory_policy can express `unlimited`, which legacy derivation cannot", () => {
    const got = resolveProductCapabilities({
      fulfillment_type: "physical",
      inventory_policy: "unlimited",
      delivery_method: "shipping",
    });
    expect(got.inventoryPolicy).toBe("unlimited");
    expect(got.needsStockGate).toBe(false);
  });
});
