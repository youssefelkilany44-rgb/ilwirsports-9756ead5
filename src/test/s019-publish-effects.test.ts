/**
 * Spec 019 T209 (part 1) — the deterministic SEO fill (FR-019-04).
 *
 * These assert the two constitution rules that matter: fill ONLY empty fields,
 * and never invent a claim. The publish-effects half of this file grows in T204.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  fillProductSeo,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  type ProductSeoProduct,
} from "@/lib/store/product-seo";
import { PRODUCT_ARTICLE_PILLARS } from "@/lib/product-article.functions";

const base: ProductSeoProduct = {
  title: "ILWIR Home Kit",
  slug: "ilwir-home-kit",
  product_kind: "physical",
  billing_model: "one_time",
  price_cents: 12900,
  currency: "MYR",
  description: null,
  metadata: {},
};

describe("fillProductSeo", () => {
  it("fills empty seo fields into metadata, within the length caps", () => {
    const out = fillProductSeo(base);
    expect(out.metadata.seo_title).toBeTruthy();
    expect(String(out.metadata.seo_title).length).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(String(out.metadata.seo_description).length).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    expect(Array.isArray(out.metadata.seo_keywords)).toBe(true);
    expect(out.filled).toEqual(
      expect.arrayContaining(["seo_title", "seo_description", "seo_keywords", "faq", "pillars"]),
    );
  });

  it("never overwrites an owner's value", () => {
    const out = fillProductSeo({
      ...base,
      metadata: { seo_title: "Hand-written title", seo_description: "Hand-written description" },
      faq: [{ q: "Real question?", a: "Real answer." }],
      pillars: ["Iman"],
    });
    expect(out.metadata.seo_title).toBeUndefined();
    expect(out.metadata.seo_description).toBeUndefined();
    expect(out.faq).toBeUndefined();
    expect(out.pillars).toBeUndefined();
    expect(out.filled).not.toContain("seo_title");
  });

  it("respects metadata.seo_locked even when the field is empty", () => {
    const out = fillProductSeo({ ...base, metadata: { seo_locked: ["seo_title", "faq"] } });
    expect(out.metadata.seo_title).toBeUndefined();
    expect(out.faq).toBeUndefined();
    // Unlocked fields still fill.
    expect(out.metadata.seo_description).toBeTruthy();
  });

  it("uses the single pillar source and never invents social proof", () => {
    const out = fillProductSeo(base);
    expect(out.pillars).toEqual([...PRODUCT_ARTICLE_PILLARS]);
    const blob = JSON.stringify(out).toLowerCase();
    for (const banned of ["best-seller", "bestseller", "5-star", "five star", "review", "rating"]) {
      expect(blob).not.toContain(banned);
    }
  });

  it("gives a free item a price-0 answer and no compare-at claim", () => {
    const out = fillProductSeo({ ...base, billing_model: "free", price_cents: 0 });
    const faq = out.faq ?? [];
    const price = faq.find((f) => f.q === "How much does it cost?");
    expect(price?.a).toBe("It is free.");
    expect(JSON.stringify(out)).not.toContain("was ");
  });

  it("external_link never promises an on-site cart", () => {
    const out = fillProductSeo({
      ...base,
      product_kind: "external_link",
      external_url: "https://partner.example/store/kit",
      billing_model: "free",
    });
    const faq = out.faq ?? [];
    expect(faq.some((f) => f.a.includes("partner.example"))).toBe(true);
    expect(JSON.stringify(faq).toLowerCase()).not.toContain("add to cart");
  });

  it("digital_download states there is nothing to ship", () => {
    const out = fillProductSeo({
      ...base,
      product_kind: "digital_download",
      download_limit: 5,
    });
    const faq = out.faq ?? [];
    expect(faq.some((f) => /nothing to ship/i.test(f.a))).toBe(true);
    expect(faq.some((f) => f.a.includes("5 downloads"))).toBe(true);
  });

  it("power_up explains the real multiplier and never claims an unpaid boost", () => {
    const out = fillProductSeo({
      ...base,
      product_kind: "power_up",
      metadata: { power_up: { multiplier: 2, duration_hours: 24 } },
    });
    const faq = out.faq ?? [];
    expect(faq.some((f) => f.a.includes("2x"))).toBe(true);
    expect(faq.some((f) => /payment is confirmed/i.test(f.a))).toBe(true);
    expect(faq.some((f) => /never multiplies the multiplier/i.test(f.a))).toBe(true);
  });

  it("returns at most five FAQ entries", () => {
    const out = fillProductSeo(base);
    expect((out.faq ?? []).length).toBeLessThanOrEqual(5);
  });
});

describe("buildProductArticle", () => {
  const product = {
    ...base,
    product_kind: "physical",
    delivery_method: "local courier",
    sport_slug: "futsal",
  };

  it("is deterministic and answer-first", async () => {
    const { buildProductArticle } = await import("@/lib/store/product-article-template");
    const a = buildProductArticle(product);
    const b = buildProductArticle(product);
    expect(a.body_md).toBe(b.body_md);
    expect(a.body_md.startsWith("# ILWIR Home Kit")).toBe(true);
    expect(a.body_md).toContain("It costs MYR 129.");
    expect(a.body_md).toContain("local courier");
    expect(a.slug).toBe("ilwir-home-kit");
  });

  it("threads the pillars, the FAQ and the PDP CTA, plus a sport link", async () => {
    const { buildProductArticle } = await import("@/lib/store/product-article-template");
    const out = buildProductArticle(product);
    for (const pillar of PRODUCT_ARTICLE_PILLARS) expect(out.body_md).toContain(pillar);
    expect(out.body_md).toContain("## Frequently asked questions");
    expect(out.body_md).toContain("(/product/ilwir-home-kit)");
    expect(out.body_md).toContain("/sessions?sport=futsal");
    expect(out.faq.length).toBeGreaterThan(0);
    expect(out.seo_title.length).toBeLessThanOrEqual(SEO_TITLE_MAX);
    expect(out.meta_description.length).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
  });

  it("invents no social proof in the body", async () => {
    const { buildProductArticle } = await import("@/lib/store/product-article-template");
    const blob = buildProductArticle(product).body_md.toLowerCase();
    for (const banned of ["best-seller", "bestseller", "5-star", "reviews", "rated"]) {
      expect(blob).not.toContain(banned);
    }
  });
});

describe("T106 wiring — publish runs the effects and can never fail on them", () => {
  it("publishProduct, unpublishProduct and publishScheduledProduct all call the effects", () => {
    const src = readFileSync("src/lib/store/product-authority.server.ts", "utf8");
    expect(src).toContain('await import("@/lib/store/publish-effects.server")');
    expect(src).toContain("store.publish_effects_failed");
    // Manual publish + the scheduled cron path both publish.
    expect(src.match(/runPublishEffects\("onProductPublished"/g)?.length).toBe(2);
    expect(src.match(/runPublishEffects\("onProductUnpublished"/g)?.length).toBe(1);
  });

  it("the legacy ILIKE article sync has one owner, on product_id", () => {
    const legacy = readFileSync("src/lib/product-article.functions.ts", "utf8");
    expect(legacy).not.toContain("syncProductArticleVisibility");
    const effects = readFileSync("src/lib/store/publish-effects.server.ts", "utf8");
    expect(effects).toContain("syncProductArticleVisibility");
    expect(effects).not.toContain("ilike");
  });

  it("onProductPublished resolves (never throws) when the product read fails", async () => {
    const { onProductPublished } = await import("@/lib/store/publish-effects.server");
    const result = await onProductPublished("00000000-0000-0000-0000-0000000000ff");
    expect(result.ok).toBe(false);
    expect(result.failed).toContain("read");
  });
});
