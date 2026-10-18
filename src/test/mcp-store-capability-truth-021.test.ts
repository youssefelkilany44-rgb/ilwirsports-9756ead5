// 021 T040 / FR-022 / FR-023 — capability fields are checked against merged catalogue truth before a patch can expose a
// product. Owner decision 2026-10-19: the capability fields are the ones validateProductCatalogTruth already checks. The
// cross-field rule there is billing_model against price_cents: a `free` line may be priced at zero, every other line needs
// a price above zero. The rule applies to LIVE products only, because a draft is not yet exposed.
// Disposition: product_kind, inventory_policy and external_url are checked by the publish readiness path, not by this
// cross-field rule, so they are not part of this check.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { capabilityConflicts, CAPABILITY_FIELDS } from "@/lib/store-capability-truth";
import { priceMatchesBilling } from "@/lib/store-product-truth";

const ROOT = join(__dirname, "..", "..");

describe("021 T040 the shared price rule", () => {
  it("a free line may be zero, a paid line may not", () => {
    expect(priceMatchesBilling("free", 0)).toBe(true);
    expect(priceMatchesBilling("free", 1900)).toBe(true);
    expect(priceMatchesBilling("paid", 0)).toBe(false);
    expect(priceMatchesBilling("paid", 1900)).toBe(true);
  });

  it("rejects a non-integer price on every line", () => {
    expect(priceMatchesBilling("free", 1.5)).toBe(false);
    expect(priceMatchesBilling("paid", 19.9)).toBe(false);
  });
});

describe("021 T040 capability conflicts against merged truth", () => {
  it("the checked capability fields are billing_model and price_cents", () => {
    expect([...CAPABILITY_FIELDS].sort()).toEqual(["billing_model", "price_cents"]);
  });

  it("a live paid product patched to price zero is a conflict", () => {
    expect(capabilityConflicts({ is_active: true, status: "published", billing_model: "paid", price_cents: 0 })).toEqual([
      "price_must_match_billing",
    ]);
  });

  it("a live free line with a positive price is not a conflict (the free rule allows zero and positive)", () => {
    // Free allows zero and positive prices alike. The conflict is only a paid line at zero.
    expect(capabilityConflicts({ is_active: true, billing_model: "free", price_cents: 1900 })).toEqual([]);
  });

  it("a live product with a consistent price is not a conflict", () => {
    expect(capabilityConflicts({ is_active: true, billing_model: "paid", price_cents: 1900 })).toEqual([]);
    expect(capabilityConflicts({ status: "published", billing_model: "free", price_cents: 0 })).toEqual([]);
  });

  it("a draft is not checked, because it cannot yet expose a product", () => {
    expect(capabilityConflicts({ is_active: false, status: "draft", billing_model: "paid", price_cents: 0 })).toEqual([]);
  });
});

describe("021 T040 the authority applies the rule to every patch that touches a capability field", () => {
  it("readMutation calls capabilityConflicts and refuses with capability_conflict", () => {
    const src = readFileSync(join(ROOT, "src/lib/store/product-authority.server.ts"), "utf8");
    expect(src).toContain("capabilityConflicts(");
    expect(src).toContain('"capability_conflict"');
  });

  it("the shared truth module uses the same price rule (one definition, not two)", () => {
    const truth = readFileSync(join(ROOT, "src/lib/store-product-truth.ts"), "utf8");
    expect(truth).toMatch(/priceMatchesBilling\(product\.billing_model,\s*product\.price_cents\)/);
  });
});
