import { describe, expect, it } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  linkedArticleAuthor,
  displayArticleAuthor,
  newArticleAuthor,
  editorialDisclosure,
} from "@/lib/article-author-identity";
import {
  buildArticleGraph,
  FOUNDER_NAME,
  FOUNDER_PROFILE_SLUG,
  isVerifiedFounderByline,
} from "@/lib/seo-jsonld";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const article = (authorName?: string) =>
  buildArticleGraph({
    article: {
      url: "https://ilwirsports.app/blog/test-canonical",
      title: "Test",
      description: "Test",
      datePublished: "2026-11-10T10:00:00+08:00",
      authorName,
    },
    breadcrumbs: [{ name: "Home", url: "https://ilwirsports.app" }],
  }) as { "@graph": Array<Record<string, unknown>> };

describe("Spec036 A49 owner-selected founder alias stays visible without misattributing strangers", () => {
  it("preserves the chosen visible Yusuf Kilany byline while linking to the verified founder profile", () => {
    expect(displayArticleAuthor("Yusuf Kilany")).toEqual({
      byline: "Yusuf Kilany",
      title: "Founder, ILWIR Sports",
    });
    expect(linkedArticleAuthor(displayArticleAuthor("Yusuf Kilany").byline)).toMatchObject({
      name: "Yusuf Kilany",
      href: "/authors/yusuf-hatem",
    });
    expect(article("Yusuf Kilany")["@graph"][0].author).toEqual({
      "@id": "https://ilwirsports.app/#founder",
    });
    const reader = read("src/lib/admin-articles.functions.ts");
    expect(reader).toContain("displayArticleAuthor((publicRow as any)?.author_name)");
    expect(reader).not.toContain("isFounder ? FOUNDER_NAME : authorName");
  });
  it("never credits a blank or unrelated article to the founder", () => {
    expect(displayArticleAuthor(null)).toEqual({
      byline: "ILWIR Editorial",
      title: "ILWIR Editorial team",
    });
    expect(displayArticleAuthor("Sports Guest Writer")).toEqual({
      byline: "Sports Guest Writer",
      title: "Contributor",
    });
    expect(displayArticleAuthor("Yusuf Hatem").title).toBe("Founder, ILWIR Sports");
  });
});

describe("Spec 036 A48 factual author identity and small photo", () => {
  it("links official editorial to its team profile without using the founder's face", () => {
    expect(linkedArticleAuthor("ILWIR Editorial")).toEqual({
      name: "ILWIR Editorial",
      href: "/authors/ilwir-editorial",
      avatar: null,
    });
  });
  it("links only the real founder names to his profile and owner-supplied portrait", () => {
    for (const name of [FOUNDER_NAME, "Yusuf Kilany"]) {
      expect(isVerifiedFounderByline(name)).toBe(true);
      expect(linkedArticleAuthor(name)).toEqual({
        name,
        href: `/authors/${FOUNDER_PROFILE_SLUG}`,
        avatar: "/authors/yusuf-hatem-avatar.jpg",
      });
    }
    const picture = statSync(resolve(process.cwd(), "public/authors/yusuf-hatem-avatar.jpg"));
    expect(picture.size).toBeGreaterThan(1000);
    expect(picture.size).toBeLessThan(80_000);
  });
  it("never assigns unknown writers or absent bylines to the founder", () => {
    expect(linkedArticleAuthor("Sports Guest Writer")).toEqual({
      name: "Sports Guest Writer",
      href: null,
      avatar: null,
    });
    const thirdParty = article("Sports Guest Writer")["@graph"];
    expect(JSON.stringify(thirdParty)).not.toContain("Graduate Mechatronics Engineer");
    expect(thirdParty[0].author).toEqual({ "@type": "Person", name: "Sports Guest Writer" });
    const unknown = article()["@graph"];
    expect(unknown[0].author).toEqual({ "@id": "https://ilwirsports.app#organization" });
  });
  it("only inserts the founder Person graph node for his actual credited byline", () => {
    const founder = article(FOUNDER_NAME)["@graph"];
    expect(founder[0].author).toEqual({ "@id": "https://ilwirsports.app/#founder" });
    expect(JSON.stringify(founder)).toContain("/authors/yusuf-hatem-avatar.jpg");
    expect(
      founder.find((node) => node["@id"] === "https://ilwirsports.app/#founder")?.alternateName,
    ).toContain("Yusuf Kilany");
  });
  it("renders accessible byline links and a strictly 24px non-zoomable face", () => {
    const route = read("src/routes/blog.$slug.tsx");
    expect(route).toContain("linkedArticleAuthor(a.author_byline)");
    expect(route).toContain("Read about author");
    expect(route).toMatch(/width=\{24\}\s+height=\{24\}/);
    expect(route).toContain("pointer-events-none h-6 w-6");
    expect(route).toContain("byline.href");
    const profile = read("src/routes/authors.$slug.tsx");
    expect(profile).toContain("author.slug === FOUNDER_PROFILE_SLUG && author.avatar");
    expect(profile).toContain('avatar: "/authors/yusuf-hatem-avatar.jpg"');
  });
});

describe("owner-author choice for new CMS articles", () => {
  it("defaults only new omitted bylines to the same verified Yusuf Hatem profile", () => {
    expect(newArticleAuthor(undefined)).toBe(FOUNDER_NAME);
    expect(newArticleAuthor(null)).toBe("ILWIR Editorial");
    expect(newArticleAuthor("Independent Writer")).toBe("Independent Writer");
    expect(displayArticleAuthor(null).byline).toBe("ILWIR Editorial");
    expect(linkedArticleAuthor(newArticleAuthor(undefined)).avatar).toBe(
      "/authors/yusuf-hatem-avatar.jpg",
    );
  });
  it("discloses AI assistance only from actual metadata", () => {
    expect(editorialDisclosure({ auto: true })).toBe(true);
    expect(editorialDisclosure({ ai_assisted: true })).toBe(true);
    expect(editorialDisclosure({})).toBe(false);
    expect(editorialDisclosure({ auto: "true" })).toBe(false);
  });
});
