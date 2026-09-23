/**
 * Spec 014 T-014-052 — the two MISSING product-creation field groups.
 *
 * T-014-051 proved exactly two FR-241 groups were MISSING. This builds those two
 * and nothing else — building any of the other 15 is the duplication FD-7 exists
 * to prevent.
 *
 * The negative controls are the ones the task names:
 *   "Shipping/weight fields must be ABSENT for a purely digital product"
 *   "A client-supplied price is ignored server-side"
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { productSchema } from "@/lib/store-product-schema";
import {
  visibleProductFields,
  isProductFieldVisible,
  PRODUCT_FIELD_IDS,
} from "@/lib/product-field-visibility";
import { resolveProductCapabilities } from "@/lib/product-capabilities";

const DIALOG = readFileSync("src/routes/admin.store.products/-product-dialog.tsx", "utf8");

describe("T-014-052: compare price (group 7, MISSING -> built)", () => {
  it("the schema accepts it — without this zod would silently strip it", () => {
    const parsed = productSchema.parse({
      title: "Obsidian Energy",
      slug: "obsidian-energy",
      price_cents: 25980,
      compare_at_price_cents: 32900,
    });
    // The whole point: a field added to the form alone is dropped by
    // `productSchema.parse` in upsertProduct's inputValidator.
    expect(parsed.compare_at_price_cents).toBe(32900);
  });

  it("rejects a negative compare price", () => {
    const r = productSchema.safeParse({
      title: "x",
      slug: "x",
      price_cents: 100,
      compare_at_price_cents: -1,
    });
    expect(r.success).toBe(false);
  });

  it("is nullable — clearing it must be possible", () => {
    const parsed = productSchema.parse({
      title: "x",
      slug: "x",
      price_cents: 100,
      compare_at_price_cents: null,
    });
    expect(parsed.compare_at_price_cents).toBeNull();
  });

  it("the dialog renders a control bound to it", () => {
    expect(DIALOG).toContain("compare_at_price_cents");
  });
});

describe("T-014-052: preorder + unlock level (group 8, MISSING -> built)", () => {
  it("the schema accepts preorder and unlock_level", () => {
    const parsed = productSchema.parse({
      title: "Preorder Jersey",
      slug: "preorder-jersey",
      price_cents: 25980,
      preorder: true,
      unlock_level: 3,
    });
    expect(parsed.preorder).toBe(true);
    expect(parsed.unlock_level).toBe(3);
  });

  it("rejects a negative unlock level", () => {
    const r = productSchema.safeParse({
      title: "x",
      slug: "x",
      price_cents: 1,
      unlock_level: -2,
    });
    expect(r.success).toBe(false);
  });

  it("the dialog renders controls bound to both", () => {
    expect(DIALOG).toContain("preorder");
    expect(DIALOG).toContain("unlock_level");
  });
});

describe("T-014-052: visibility is driven by resolveProductCapabilities", () => {
  it("ACCEPTANCE: a physical preorder product can express preorder", () => {
    const { fields, supported } = visibleProductFields({ product_kind: "physical", preorder: true });
    expect(supported).toBe(true);
    expect(fields).toContain("preorder");
  });

  it("a physical non-preorder product gets the stock gate, so preorder is offered", () => {
    const { fields } = visibleProductFields({ product_kind: "physical", preorder: false });
    expect(fields).toContain("preorder");
  });

  it("NEGATIVE CONTROL: a purely digital product has NO shipping/weight fields", () => {
    const { fields } = visibleProductFields({ product_kind: "power_up" });
    expect(fields).not.toContain("shipping_weight");
    expect(fields).not.toContain("shipping_dimensions");
    expect(isProductFieldVisible("shipping_weight", { product_kind: "power_up" })).toBe(false);
  });

  it("NEGATIVE CONTROL: a physical product DOES have shipping/weight fields", () => {
    const { fields } = visibleProductFields({ product_kind: "physical" });
    expect(fields).toContain("shipping_weight");
    expect(fields).toContain("shipping_dimensions");
  });

  it("NEGATIVE CONTROL: an unlimited entitlement is NOT offered a preorder field", () => {
    // needsStockGate is false for power_up, so a preorder toggle would be a
    // control that does nothing — worse than absent.
    const { fields } = visibleProductFields({ product_kind: "power_up" });
    expect(fields).not.toContain("preorder");
  });

  it("an UNKNOWN kind falls back to the universal set only — never guesses", () => {
    const { fields, supported } = visibleProductFields({ product_kind: "not_a_kind" });
    expect(supported).toBe(false);
    expect(fields).not.toContain("shipping_weight");
    expect(fields).not.toContain("preorder");
    expect(fields).not.toContain("pu_multiplier");
    expect(fields).toContain("title");
  });

  it("a REFUSED capability combination shows the universal set only", () => {
    const { fields, supported } = visibleProductFields({
      fulfillment_type: "digital",
      delivery_method: "shipping",
    });
    expect(supported).toBe(false);
    expect(fields).not.toContain("shipping_weight");
  });

  it("every returned field id is a declared field id", () => {
    const cases = [{ product_kind: "physical" }, { product_kind: "power_up" }, null, undefined];
    for (const c of cases) {
      for (const f of visibleProductFields(c).fields) {
        expect(PRODUCT_FIELD_IDS as readonly string[]).toContain(f);
      }
    }
  });

  it("the dialog uses the shared resolver, NOT a hand-written kind switch", () => {
    // The task's architecture constraint, asserted. A local
    // `product_kind === "power_up"` gate for these fields is what it forbids.
    expect(DIALOG).toContain("visibleProductFields");
  });
});

describe("T-014-052: server-side authority", () => {
  it("NEGATIVE CONTROL: the server validates with productSchema, not the client", () => {
    const admin = readFileSync("src/lib/admin.functions.ts", "utf8");
    expect(admin).toContain("productSchema.parse");
    expect(admin).toContain("assertStaff");
  });

  it("NEGATIVE CONTROL: order pricing is read from the database, never from the client", () => {
    // "A client-supplied price is ignored server-side."
    const guest = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    // The price map is built from a DB select, then used — a client-sent price
    // has no path into it.
    expect(guest).toMatch(/\.select\(\s*"[^"]*price_cents/);
    expect(guest).toContain("unit_price_cents");
  });

  it("capabilities still resolve as before for the two legacy kinds", () => {
    expect(resolveProductCapabilities({ product_kind: "physical" }).needsShipping).toBe(true);
    expect(resolveProductCapabilities({ product_kind: "power_up" }).needsShipping).toBe(false);
  });
});
