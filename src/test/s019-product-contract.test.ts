/**
 * Spec 019 T107 — product contract, single publish authority, scheduled
 * publish via the authority, free power-up claim.
 */
import { describe, expect, it } from "vitest";
import {
  CONTRACT_KINDS,
  SUBSCRIPTION_REFUSAL,
  contractToProductFields,
  parseProductCreateInput,
} from "@/lib/store/product-contract";

const KIND_EXTRAS: Record<(typeof CONTRACT_KINDS)[number], Record<string, unknown>> = {
  physical: {},
  digital_download: {},
  external_link: { external_url: "https://partner.example.com/item" },
  power_up: { power_up: { multiplier: 2, duration_hours: 24 } },
};

function fieldsOf(result: ReturnType<typeof parseProductCreateInput>): string[] {
  return result.ok ? [] : result.errors.map((e) => e.field);
}

describe("T101 product contract — every kind × billing pair", () => {
  for (const kind of CONTRACT_KINDS) {
    it(`${kind} × free parses with price 0`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "free", ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value.price_cents).toBe(0);
    });

    it(`${kind} × one_time parses with an explicit price`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "one_time", price_cents: 4900, ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(true);
    });

    it(`${kind} × one_time without a price is refused on price_cents`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "one_time", ...KIND_EXTRAS[kind] });
      expect(fieldsOf(result)).toContain("price_cents");
    });

    it(`${kind} × subscription is refused with the memberships message`, () => {
      const result = parseProductCreateInput({ title: "Item", product_kind: kind, billing_model: "subscription", price_cents: 1000, ...KIND_EXTRAS[kind] });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errors).toContainEqual({ field: "billing_model", message: SUBSCRIPTION_REFUSAL });
      }
    });
  }

  it("uses the exact subscription refusal text from tasks.md", () => {
    expect(SUBSCRIPTION_REFUSAL).toBe("Subscriptions are not products — manage memberships in /admin/memberships.");
  });

  it("free refuses a non-zero price and any compare-at price", () => {
    const result = parseProductCreateInput({ title: "Free", billing_model: "free", price_cents: 100, compare_at_price_cents: 500 });
    expect(fieldsOf(result)).toEqual(expect.arrayContaining(["price_cents", "compare_at_price_cents"]));
  });

  it("defaults kind to physical and billing to one_time", () => {
    const result = parseProductCreateInput({ title: "Tee", price_cents: 5000 });
    expect(result.ok && result.value.product_kind).toBe("physical");
    expect(result.ok && result.value.billing_model).toBe("one_time");
  });

  it("external_link requires an https external_url", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100 }))).toContain("external_url");
    expect(
      fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100, external_url: "http://x.example.com" })),
    ).toContain("external_url");
    expect(
      fieldsOf(parseProductCreateInput({ title: "Link", product_kind: "external_link", price_cents: 100, external_url: "javascript:alert(1)" })),
    ).toContain("external_url");
  });

  it("power_up enforces multiplier 1.1–5 and duration_hours 1–720", () => {
    const base = { title: "Boost", product_kind: "power_up", price_cents: 500 };
    expect(fieldsOf(parseProductCreateInput(base))).toContain("power_up");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 1.05, duration_hours: 24 } }))).toContain("power_up.multiplier");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 5.5, duration_hours: 24 } }))).toContain("power_up.multiplier");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 2, duration_hours: 0 } }))).toContain("power_up.duration_hours");
    expect(fieldsOf(parseProductCreateInput({ ...base, power_up: { multiplier: 2, duration_hours: 721 } }))).toContain("power_up.duration_hours");
    expect(parseProductCreateInput({ ...base, power_up: { multiplier: 1.1, duration_hours: 1 } }).ok).toBe(true);
    expect(parseProductCreateInput({ ...base, power_up: { multiplier: 5, duration_hours: 720 } }).ok).toBe(true);
  });

  it("refuses an unknown kind on product_kind", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "X", product_kind: "membership", price_cents: 1 }))).toContain("product_kind");
  });

  it("is not a loose passthrough: fields foreign to the kind are refused by name", () => {
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, external_url: "https://a.example.com" }))).toContain("external_url");
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, is_active: true }))).toContain("is_active");
    expect(fieldsOf(parseProductCreateInput({ title: "Tee", price_cents: 1, metadata: { anything: 1 } }))).toContain("metadata");
  });

  it("maps every contract field to a persisted column", () => {
    const link = parseProductCreateInput({ title: "Link", product_kind: "external_link", billing_model: "free", external_url: "https://a.example.com/x" });
    expect(link.ok && contractToProductFields(link.value)).toMatchObject({
      product_kind: "external_link",
      billing_model: "free",
      price_cents: 0,
      external_url: "https://a.example.com/x",
    });
    const boost = parseProductCreateInput({ title: "Boost", product_kind: "power_up", price_cents: 900, power_up: { multiplier: 2, duration_hours: 48 } });
    expect(boost.ok && contractToProductFields(boost.value)).toMatchObject({
      product_kind: "power_up",
      billing_model: "one_time",
      price_cents: 900,
      metadata: { power_up: { multiplier: 2, duration_hours: 48 } },
    });
  });
});
