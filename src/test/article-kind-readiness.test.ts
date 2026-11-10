import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  articleKind,
  usesGeographyChecks,
  pdpLinksInBody,
  primaryProductSlug,
  STORE_SPORT_SLUG,
  GUIDE_SPORT_SLUG,
  publicArticleInternalLinks,
  guidePublicationHardBlock,
} from "@/lib/article-kind";
import { pickProductHero } from "@/lib/product-article.functions";

/**
 * The SEO readiness gate scored every article as a sport x city hub. A product
 * article has no city, club or session by definition, so it lost 36 of 90
 * points before a word was read — a perfect one capped at 60/100 and the real
 * ones scored 13. The store had an auto-drafting article engine and zero
 * published articles.
 */

describe("articleKind", () => {
  it("recognises a store article", () => {
    expect(articleKind(STORE_SPORT_SLUG)).toBe("store");
    expect(articleKind("Store")).toBe("store");
    expect(articleKind(" store ")).toBe("store");
  });

  it("identifies the explicit cross-sport, first-party player-guide kind", () => {
    expect(articleKind(GUIDE_SPORT_SLUG)).toBe("guide");
    expect(articleKind(" Guide ")).toBe("guide");
    expect(usesGeographyChecks(articleKind("guide"))).toBe(false);
    expect(articleKind("guides")).toBe("hub");
  });

  it("treats every sport as a hub article", () => {
    for (const s of ["football", "futsal", "padel", "badminton"]) {
      expect(articleKind(s)).toBe("hub");
    }
  });

  it("treats an unset sport as a hub so the strict gate still applies", () => {
    // Failing open here would let an unclassified article skip the geography
    // checks entirely.
    expect(articleKind(null)).toBe("hub");
    expect(articleKind("")).toBe("hub");
  });

  it("applies geography checks to hubs only", () => {
    expect(usesGeographyChecks(articleKind("futsal"))).toBe(true);
    expect(usesGeographyChecks(articleKind("store"))).toBe(false);
  });
});

describe("publicArticleInternalLinks", () => {
  it("counts factual, distinct public guide navigation including the /sessions landing page", () => {
    const md = "[Browse sessions](/sessions) [About](/about) [another sessions](/sessions) [Sport](/sports-malaysia) [Editor](/editorial-policy)";
    expect(publicArticleInternalLinks(md)).toEqual(["/sessions", "/about", "/sports-malaysia", "/editorial-policy"]);
  });
  it("refuses external, private, protocol-relative and fake root links", () => {
    expect(publicArticleInternalLinks("[private](/profile) [admin](/admin/articles) [other](https://example.org) [bad](//evil.test) [fake](/sessions-invented)")).toEqual([]);
  });
});

describe("cross-sport guide hard quality gate", () => {
  const required = ["internal_links", "guide_sessions", "body_length", "faq", "author_profile", "duplicate_exact", "duplicate_near"];
  it("requires every content, evidence-navigation and authorship gate", () => {
    const green = required.map((key) => ({ key, ok: true }));
    expect(guidePublicationHardBlock(green)).toBe(false);
    for (const key of required) {
      expect(guidePublicationHardBlock(green.map((check) => ({
        ...check, ok: check.key !== key,
      })))).toBe(true);
    }
  });
  it("does not force a decorative hero or a second related article on the first guide", () => {
    expect(guidePublicationHardBlock([
      ...required.map((key) => ({ key, ok: true })),
      { key: "hero", ok: false },
      { key: "related", ok: false },
    ])).toBe(false);
  });
});

describe("pdpLinksInBody", () => {
  it("finds a product link in a markdown CTA", () => {
    const body = "Great jersey.\n\n**Ready?** [Shop the Obsidian Energy →](/product/ilwir-obsidian-energy)\n";
    expect(pdpLinksInBody(body)).toEqual(["/product/ilwir-obsidian-energy"]);
    expect(primaryProductSlug(body)).toBe("ilwir-obsidian-energy");
  });

  it("de-duplicates repeated links to the same product", () => {
    const body = "[a](/product/x) middle [b](/product/x) end [c](/product/y)";
    expect(pdpLinksInBody(body)).toEqual(["/product/x", "/product/y"]);
    expect(primaryProductSlug(body)).toBe("x");
  });

  it("ignores links to other sections", () => {
    const body = "[clubs](/clubs/abc) and [blog](/blog/def)";
    expect(pdpLinksInBody(body)).toEqual([]);
    expect(primaryProductSlug(body)).toBeNull();
  });

  it("handles an empty or missing body", () => {
    expect(pdpLinksInBody(null)).toEqual([]);
    expect(pdpLinksInBody("")).toEqual([]);
    expect(primaryProductSlug(undefined)).toBeNull();
  });

  it("does not treat a bare /product/ with no slug as a link", () => {
    expect(pdpLinksInBody("[x](/product/)")).toEqual([]);
  });
});

describe("pickProductHero", () => {
  it("uses the first gallery image by position, not array order", () => {
    expect(
      pickProductHero({
        product_images: [
          { url: "https://cdn/b.jpg", position: 2 },
          { url: "https://cdn/a.jpg", position: 1 },
        ],
      }),
    ).toBe("https://cdn/a.jpg");
  });

  it("falls back to the thumbnail when there are no gallery images", () => {
    expect(pickProductHero({ product_images: [], thumb_url: "https://cdn/t.jpg" })).toBe(
      "https://cdn/t.jpg",
    );
  });

  it("returns null rather than a placeholder when the product has no image", () => {
    // A wrong hero is worse than a missing one — the gate should say "missing".
    expect(pickProductHero({})).toBeNull();
    expect(pickProductHero({ product_images: [], thumb_url: "  " })).toBeNull();
  });

  it("accepts only verified HTTPS product images, never enum values or unverified relative paths", () => {
    expect(pickProductHero({ primary_media: "video" })).toBeNull();
    expect(pickProductHero({ primary_media: "/img/hero.jpg" })).toBeNull();
    expect(pickProductHero({ primary_media: "https://cdn.example.com/product/hero.jpg" }))
      .toBe("https://cdn.example.com/product/hero.jpg");
  });

  it("skips blank image urls", () => {
    expect(
      pickProductHero({ product_images: [{ url: "   ", position: 1 }], thumb_url: "https://cdn/t.jpg" }),
    ).toBe("https://cdn/t.jpg");
  });
});

describe("the readiness gate is wired to article kind", () => {
  const src = readFileSync(
    join(process.cwd(), "src", "lib", "admin-articles.functions.ts"),
    "utf8",
  );

  it("gates the six geography checks behind `geography`", () => {
    // Sport, country, country_sport, city, clubs, sessions.
    const gated = src.split("if (geography) checks.push({").length - 1;
    expect(gated).toBe(6);
  });

  it("adds product checks only for store articles, not factual player guides", () => {
    expect(src).toContain('key: "product_linked"');
    expect(src).toContain('key: "product_cta"');
    expect(src).toContain('if (store) {');
    expect(src).toContain('if (guide) {');
    expect(src).toContain('key: "guide_sessions"');
    expect(src).toContain('const internalLinks = publicArticleInternalLinks(p.body_md)');
  });

  it("requires the linked product to be on sale", () => {
    // An article for an unbuyable product is a dead end for the reader.
    expect(src).toContain("is_active");
    expect(src).toContain("archived_at");
  });

  it("exposes the guide focus in the real editor and preserves guide-specific hard gates", () => {
    const editor = readFileSync(join(process.cwd(), "src", "routes", "admin.articles.$id.tsx"), "utf8");
    expect(editor).toContain('<option value="guide">Player guide · all sports</option>');
    expect(src).toContain("guidePublicationHardBlock(checks)");
    expect(src).toContain('key: "guide_sessions"');
  });

  it("still blocks a hub article that has no city", () => {
    // The relaxation must not leak into hub articles.
    const cityCheck = src.indexOf('key: "city"');
    expect(cityCheck).toBeGreaterThan(-1);
    expect(src.slice(cityCheck - 120, cityCheck)).toContain("if (geography)");
  });
});
