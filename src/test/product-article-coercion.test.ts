import { describe, it, expect } from "vitest";
import {
  clampText,
  coerceProductArticle,
  parseProductArticle,
  ProductArticleOutput,
  isProductPurchasable,
} from "@/lib/product-article.functions";

/**
 * The admin Products page died with a raw ZodError whenever the model wrote a
 * meta description longer than 160 characters:
 *   [{"code":"too_big","maximum":160,...,"path":["meta_description"]}]
 * These lock the repair in place — and prove the pre-fix schema really did
 * reject that same payload, so the tests are not tautological.
 */

/** The shape of a good response, used as a base for each defect. */
function validDraft(over: Record<string, unknown> = {}) {
  return {
    title: "ILWIR Obsidian Energy Jersey",
    slug: "ilwir-obsidian-energy-jersey",
    excerpt: "A modesty-first futsal jersey engineered for workrate.",
    seo_title: "ILWIR Obsidian Energy Jersey",
    meta_description: "Breathable, modesty-first futsal jersey engineered for workrate.",
    body_md: "x".repeat(700),
    faq: [
      { q: "What size?", a: "Check the size guide." },
      { q: "Wash care?", a: "Cold wash, hang dry." },
      { q: "Delivery?", a: "7-14 days across Malaysia." },
    ],
    ...over,
  };
}

describe("clampText", () => {
  it("leaves text within budget untouched", () => {
    expect(clampText("short and sweet", 160)).toBe("short and sweet");
  });

  it("never returns more than the budget", () => {
    const long = "word ".repeat(200);
    expect(clampText(long, 160).length).toBeLessThanOrEqual(160);
  });

  it("cuts on a word boundary rather than mid-word", () => {
    const out = clampText("alpha bravo charlie delta echo foxtrot", 20);
    expect(out).toBe("alpha bravo charlie");
    expect(out.endsWith("del")).toBe(false);
  });

  it("strips dangling punctuation left by the cut", () => {
    expect(clampText("alpha bravo, charlie delta", 14)).toBe("alpha bravo");
  });

  it("falls back to a hard cut when one token exceeds the budget", () => {
    const out = clampText("supercalifragilisticexpialidocious", 10);
    expect(out.length).toBeLessThanOrEqual(10);
    expect(out.length).toBeGreaterThan(0);
  });

  it("trims surrounding whitespace", () => {
    expect(clampText("   padded   ", 160)).toBe("padded");
  });
});

describe("coerceProductArticle", () => {
  it("repairs the exact 161-char meta_description that crashed the page", () => {
    // Guard: this payload must genuinely fail the raw schema, or the test proves nothing.
    const overlong = "a".repeat(161);
    const broken = validDraft({ meta_description: overlong });
    expect(ProductArticleOutput.safeParse(broken).success).toBe(false);

    const fixed = parseProductArticle(broken);
    expect(fixed.meta_description.length).toBeLessThanOrEqual(160);
  });

  it("clamps every length-capped field at once", () => {
    const parsed = parseProductArticle(
      validDraft({
        title: "t".repeat(400),
        excerpt: "e".repeat(900),
        seo_title: "s".repeat(200),
        meta_description: "m".repeat(500),
      }),
    );
    expect(parsed.title.length).toBeLessThanOrEqual(120);
    expect(parsed.excerpt.length).toBeLessThanOrEqual(280);
    expect(parsed.seo_title.length).toBeLessThanOrEqual(60);
    expect(parsed.meta_description.length).toBeLessThanOrEqual(160);
  });

  it("re-slugifies a human-readable slug the regex would reject", () => {
    const broken = validDraft({ slug: "ILWIR Obsidian Energy: The Review!" });
    expect(ProductArticleOutput.safeParse(broken).success).toBe(false);
    expect(parseProductArticle(broken).slug).toBe("ilwir-obsidian-energy-the-review");
  });

  it("derives a slug from the title when the model omits it", () => {
    expect(parseProductArticle(validDraft({ slug: "" })).slug).toBe("ilwir-obsidian-energy-jersey");
  });

  it("trims an over-long FAQ to the six the schema allows", () => {
    const faq = Array.from({ length: 9 }, (_, i) => ({ q: `Q${i}?`, a: `A${i}.` }));
    expect(parseProductArticle(validDraft({ faq })).faq).toHaveLength(6);
  });

  it("clamps long FAQ answers instead of rejecting the article", () => {
    const faq = [
      { q: "Sizing?", a: "a".repeat(2000) },
      { q: "Wash?", a: "Cold." },
      { q: "Ship?", a: "Fast." },
    ];
    expect(parseProductArticle(validDraft({ faq })).faq[0].a.length).toBeLessThanOrEqual(800);
  });

  it("still rejects output with nothing to salvage", () => {
    // A body far under length is not a formatting slip — there is no article.
    expect(() => parseProductArticle(validDraft({ body_md: "too short" }))).toThrow();
    // Fewer than three FAQ entries cannot be repaired by clamping.
    expect(() => parseProductArticle(validDraft({ faq: [{ q: "Only?", a: "One." }] }))).toThrow();
  });

  it("passes a clean response through unchanged", () => {
    const good = validDraft();
    const parsed = parseProductArticle(good);
    expect(parsed.meta_description).toBe(good.meta_description);
    expect(parsed.title).toBe(good.title);
  });

  it("does not throw on a non-object response", () => {
    expect(coerceProductArticle(null)).toBe(null);
    expect(coerceProductArticle("nope")).toBe("nope");
  });
});

describe("isProductPurchasable", () => {
  it("treats a live, active, visible product as purchasable", () => {
    expect(
      isProductPurchasable({ is_active: true, archived_at: null, status: "published", catalog_visible: true }),
    ).toBe(true);
  });

  it("is false once the product is deactivated, archived or hidden", () => {
    expect(isProductPurchasable({ is_active: false })).toBe(false);
    expect(isProductPurchasable({ archived_at: "2026-08-01T00:00:00Z" })).toBe(false);
    expect(isProductPurchasable({ catalog_visible: false })).toBe(false);
    expect(isProductPurchasable({ status: "draft" })).toBe(false);
  });

  it("defaults to purchasable when a flag is simply absent", () => {
    expect(isProductPurchasable({})).toBe(true);
  });
});
