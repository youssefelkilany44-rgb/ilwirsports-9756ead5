/**
 * Product input schema — the validation gate for every product create/update
 * (upsertProduct). Locks the non-obvious guards so a schema edit can't silently
 * loosen them: integer non-negative prices, ISO-4217 currency, .strict()
 * pillars, and the faq/spin caps.
 */
import { describe, expect, it } from "vitest";
import { productSchema } from "@/lib/store-product-schema";

const base = { title: "ILWIR Obsidian Energy", slug: "ilwir-obsidian-energy", price_cents: 7900 };

describe("productSchema", () => {
  it("accepts a minimal valid product and defaults currency to MYR", () => {
    const r = productSchema.parse(base);
    expect(r.currency).toBe("MYR");
    expect(r.price_cents).toBe(7900);
  });

  it("requires a title and a slug", () => {
    expect(productSchema.safeParse({ slug: "x", price_cents: 1 }).success).toBe(false);
    expect(productSchema.safeParse({ title: "x", price_cents: 1 }).success).toBe(false);
  });

  it("rejects a negative or fractional price (money guard)", () => {
    expect(productSchema.safeParse({ ...base, price_cents: -1 }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, price_cents: 79.5 }).success).toBe(false);
  });

  it("accepts a free product (price_cents 0)", () => {
    expect(productSchema.safeParse({ ...base, price_cents: 0 }).success).toBe(true);
  });

  it("enforces currency from allowlist and rejects invalid currencies like XXX or MRM", () => {
    expect(productSchema.safeParse({ ...base, currency: "RM" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, currency: "usd" }).success).toBe(true);
    expect(productSchema.safeParse({ ...base, currency: "USD" }).success).toBe(true);
    expect(productSchema.safeParse({ ...base, currency: "MYR" }).success).toBe(true);
    expect(productSchema.safeParse({ ...base, currency: "SGD" }).success).toBe(true);
    // Negative control: invalid currency codes must be rejected at write boundary
    expect(productSchema.safeParse({ ...base, currency: "XXX" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, currency: "MRM" }).success).toBe(false);
  });

  it("restricts product_kind and validation_intent to their enums", () => {
    expect(productSchema.safeParse({ ...base, product_kind: "digital" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, product_kind: "power_up" }).success).toBe(true);
    expect(productSchema.safeParse({ ...base, validation_intent: "ship" }).success).toBe(false);
    expect(productSchema.safeParse({ ...base, validation_intent: "publish" }).success).toBe(true);
  });

  it("rejects a non-canonical pillar key (strict pillars)", () => {
    expect(
      productSchema.safeParse({ ...base, pillars: { iman: "sincerity" } }).success,
    ).toBe(true);
    expect(
      productSchema.safeParse({ ...base, pillars: { greed: "nope" } }).success,
    ).toBe(false);
  });

  it("caps faq at 12 entries and spin_frames at 72 urls", () => {
    const faq = Array.from({ length: 13 }, () => ({ q: "q", a: "a" }));
    expect(productSchema.safeParse({ ...base, faq }).success).toBe(false);
    const frames = Array.from({ length: 73 }, (_, i) => `https://cdn.ilwir.app/f${i}.jpg`);
    expect(productSchema.safeParse({ ...base, spin_frames: frames }).success).toBe(false);
  });

  it("requires video/poster fields to be valid URLs when present", () => {
    expect(productSchema.safeParse({ ...base, video_url: "not-a-url" }).success).toBe(false);
    expect(
      productSchema.safeParse({ ...base, video_url: "https://cdn.ilwir.app/v.mp4" }).success,
    ).toBe(true);
  });

  it("rejects an oversized title", () => {
    expect(productSchema.safeParse({ ...base, title: "a".repeat(201) }).success).toBe(false);
  });
});
