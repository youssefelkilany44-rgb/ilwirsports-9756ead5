import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseProductCreateInput, contractToProductFields } from "@/lib/store/product-contract";

/**
 * C2-07 — the capability atoms must survive the create path.
 *
 * The resolver that decides how a product is fulfilled reads `fulfillment_type`,
 * `inventory_policy`, `delivery_method` and `payment_policy` — not the legacy
 * `product_kind` string. Before this change the create contract had none of
 * them, so:
 *
 *   - a caller could not ask for a service or entitlement product at all, and
 *   - `contractToProductFields` would have dropped them even if it could.
 *
 * Both halves are pinned here, because accepting a field and then not writing it
 * is worse than refusing it: the caller believes the product is digital while
 * the row says physical.
 */

const BASE = { title: "Collar", product_kind: "physical", billing_model: "one_time", price_cents: 1000 };

describe("the create contract accepts the capability atoms", () => {
  it("accepts a service product through fulfillment_type", () => {
    const r = parseProductCreateInput({ ...BASE, fulfillment_type: "service" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.fulfillment_type).toBe("service");
  });

  it("accepts an entitlement", () => {
    const r = parseProductCreateInput({ ...BASE, fulfillment_type: "entitlement" });
    expect(r.ok).toBe(true);
  });

  it("accepts the inventory, delivery and payment policies", () => {
    const r = parseProductCreateInput({
      ...BASE,
      inventory_policy: "unlimited",
      delivery_method: "download",
      payment_policy: "external_provider",
    });
    expect(r.ok).toBe(true);
  });

  it("accepts the package requirement and the two limits", () => {
    const r = parseProductCreateInput({
      ...BASE,
      requires_package: true,
      free_claim_limit: 1,
      download_limit: 5,
    });
    expect(r.ok).toBe(true);
  });

  it("still refuses an unknown atom value by name", () => {
    const r = parseProductCreateInput({ ...BASE, fulfillment_type: "telepathy" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.field === "fulfillment_type")).toBe(true);
  });

  it("still refuses a field that is not part of the contract", () => {
    const r = parseProductCreateInput({ ...BASE, nonsense: 1 });
    expect(r.ok).toBe(false);
  });
});

describe("the atoms reach the insert payload", () => {
  it("forwards every atom that was supplied", () => {
    const r = parseProductCreateInput({
      ...BASE,
      fulfillment_type: "digital",
      inventory_policy: "unlimited",
      delivery_method: "download",
      payment_policy: "external_provider",
      requires_package: false,
      free_claim_limit: 2,
      download_limit: 4,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fields = contractToProductFields(r.value);
    expect(fields).toMatchObject({
      fulfillment_type: "digital",
      inventory_policy: "unlimited",
      delivery_method: "download",
      payment_policy: "external_provider",
      requires_package: false,
      free_claim_limit: 2,
      download_limit: 4,
    });
  });

  it("omits an atom that was not supplied, so the kind default still applies", () => {
    const r = parseProductCreateInput({ ...BASE });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fields = contractToProductFields(r.value);
    for (const key of [
      "fulfillment_type",
      "inventory_policy",
      "delivery_method",
      "payment_policy",
      "requires_package",
      "free_claim_limit",
      "download_limit",
    ]) {
      expect(key in fields, `${key} must not be invented`).toBe(false);
    }
  });

  it("still carries the fields it always carried", () => {
    const r = parseProductCreateInput({ ...BASE, slug: "collar", description: "A collar." });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(contractToProductFields(r.value)).toMatchObject({
      title: "Collar",
      product_kind: "physical",
      billing_model: "one_time",
      price_cents: 1000,
      slug: "collar",
      description: "A collar.",
    });
  });
});

describe("the MCP create tool exposes what the contract accepts", () => {
  const src = readFileSync(
    resolve(__dirname, "../lib/mcp/tools/store-create-product-draft.ts"),
    "utf8",
  );

  it("offers every capability atom in its input schema", () => {
    for (const atom of [
      "fulfillment_type",
      "inventory_policy",
      "delivery_method",
      "payment_policy",
      "requires_package",
      "free_claim_limit",
      "download_limit",
    ]) {
      expect(src, `${atom} must be settable at creation`).toContain(`${atom}:`);
    }
  });

  it("validates them with the shared closed enums rather than ad-hoc lists", () => {
    expect(src).toContain("fulfillmentTypeSchema");
    expect(src).toContain("inventoryPolicySchema");
  });
});
