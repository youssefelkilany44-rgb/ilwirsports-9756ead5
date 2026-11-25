import { describe, it, expect } from "vitest";
import {
  buildProductArticleMessages,
  ensurePdpCta,
  buildFaqJsonLd,
  assembleProductArticle,
  slugifyProductArticle,
  ProductArticleOutput,
  PRODUCT_ARTICLE_PILLARS,
  type ProductArticleInput,
  type ProductArticleDraft,
} from "@/lib/product-article.functions";

const PRODUCT: ProductArticleInput = {
  title: "ILWIR Home Kit — The Signal Jersey",
  slug: "ilwir-home-kit-signal-jersey",
  description: "Breathable match jersey for futsal.",
  price_cents: 7900,
  currency: "MYR",
  sizes: ["XS", "S", "M", "L", "XL", "2XL"],
  packages: ["Signal Jersey", "Match Kit"],
};

const AI_DRAFT: ProductArticleDraft = {
  title: "The Signal Jersey: Play Cooler, Move Freer",
  slug: "signal-jersey-play-cooler",
  excerpt: "Why the ILWIR Signal Jersey is built for the modern futsal player.",
  seo_title: "ILWIR Signal Jersey — Modest Futsal Kit",
  meta_description: "Breathable, modesty-first futsal jersey engineered for workrate.",
  body_md:
    "## Fabric & Performance\nMoisture-wicking knit.\n\n## Size Guide\n| Size | Chest |\n|---|---|\n| M | 96cm |\n\n## Why ILWIR\nBuilt on Iman and Workrate.\n" +
    "More body ".repeat(80),
  faq: [
    { q: "How does it fit?", a: "True to size; size up for a looser cut." },
    { q: "How do I wash it?", a: "Cold wash, hang dry." },
    { q: "How long is delivery?", a: "Ships within 14 days." },
  ],
};

describe("buildProductArticleMessages", () => {
  it("points the body at the canonical PDP path", () => {
    const { pdpPath, user } = buildProductArticleMessages(PRODUCT);
    expect(pdpPath).toBe("/product/ilwir-home-kit-signal-jersey");
    expect(user).toContain("/product/ilwir-home-kit-signal-jersey");
  });

  it("includes the real product price and sizes in the prompt", () => {
    const { user } = buildProductArticleMessages(PRODUCT);
    expect(user).toContain("MYR 79.00");
    expect(user).toContain("XS, S, M, L, XL, 2XL");
    expect(user).toContain("Size & Fit");
    expect(user).toContain("never invent size measurements");
  });

  it("threads the ILWIR values", () => {
    const { system } = buildProductArticleMessages(PRODUCT);
    for (const pillar of PRODUCT_ARTICLE_PILLARS) expect(system).toContain(pillar);
  });

  it("degrades gracefully when price/sizes are missing", () => {
    const { user } = buildProductArticleMessages({ title: "T", slug: "t" });
    expect(user).toContain("see store for price");
    expect(user).toContain("No verified sizing published");
    expect(user).not.toContain("XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL, 6XL");
  });
});

describe("ensurePdpCta", () => {
  it("appends a CTA link when the body has none", () => {
    const out = ensurePdpCta("No link here.", "/product/x", "Widget");
    expect(out).toContain("(/product/x)");
    expect(out).toContain("Shop the Widget");
  });

  it("is idempotent when the link already exists", () => {
    const body = "Read more at [here](/product/x).";
    expect(ensurePdpCta(body, "/product/x", "Widget")).toBe(body);
  });
});

describe("buildFaqJsonLd", () => {
  it("produces valid schema.org FAQPage structure", () => {
    const ld = buildFaqJsonLd(AI_DRAFT.faq);
    expect(ld["@type"]).toBe("FAQPage");
    expect(ld.mainEntity).toHaveLength(3);
    expect(ld.mainEntity[0]).toMatchObject({
      "@type": "Question",
      acceptedAnswer: { "@type": "Answer" },
    });
  });
});

describe("assembleProductArticle", () => {
  it("guarantees a PDP link, draft status, and store tagging", () => {
    const { pdpPath } = buildProductArticleMessages(PRODUCT);
    const a = assembleProductArticle(AI_DRAFT, PRODUCT, pdpPath);
    expect(a.status).toBe("draft");
    expect(a.sport_slug).toBe("store");
    expect(a.author_name).toBe("ILWIR Editorial");
    expect(a.body_md).toContain(pdpPath);
  });

  it("keeps a valid url-safe slug", () => {
    const { pdpPath } = buildProductArticleMessages(PRODUCT);
    const a = assembleProductArticle(AI_DRAFT, PRODUCT, pdpPath);
    expect(a.slug).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("slugifyProductArticle", () => {
  it("strips accents and punctuation", () => {
    expect(slugifyProductArticle("Café — Señor's Kit!")).toBe("cafe-senor-s-kit");
  });
});

describe("ProductArticleOutput schema", () => {
  it("accepts a well-formed AI draft", () => {
    expect(() => ProductArticleOutput.parse(AI_DRAFT)).not.toThrow();
  });

  it("rejects a too-short body (guards against thin AI output)", () => {
    expect(() => ProductArticleOutput.parse({ ...AI_DRAFT, body_md: "too short" })).toThrow();
  });

  it("rejects fewer than 3 FAQ entries", () => {
    expect(() =>
      ProductArticleOutput.parse({ ...AI_DRAFT, faq: AI_DRAFT.faq.slice(0, 2) }),
    ).toThrow();
  });
});
