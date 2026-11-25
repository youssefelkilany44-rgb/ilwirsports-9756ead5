/**
 * Build-time guarantees for /blog:
 *  - blog index emits Blog + ItemList + BreadcrumbList JSON-LD
 *  - canonical, og:image, twitter:card present
 *  - each blog post via buildSeoArticleHead emits Article + BreadcrumbList
 *    JSON-LD with image, dateModified, twitter:card, canonical
 *  - sitemap.xml includes /blog and every blog post slug
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Route as BlogRoute } from "@/routes/blog.index";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";
import { STATIC_BLOG_ENTRIES } from "@/lib/sitemap-shared";
import { APP_ORIGIN } from "@/lib/routes";

function head(route: any) {
  return route.options.head({ params: {}, loaderData: undefined, match: {} as any });
}

const blogHead = head(BlogRoute);
const blogIndexSrc = readFileSync(resolve(__dirname, "../routes/blog.index.tsx"), "utf-8");

/** Slugs rendered by the blog index, read from source so the test cannot drift. */
function indexSlugs(): string[] {
  return [...blogIndexSrc.matchAll(/slug:\s*"([^"]+)"/g)].map((m) => m[1]);
}

/** Slugs advertised to crawlers, excluding the /blog hub itself. */
function sitemapSlugs(): string[] {
  return STATIC_BLOG_ENTRIES.filter((e) => e.path !== "/blog").map((e) =>
    e.path.replace("/blog/", ""),
  );
}

// Revived 2026-09-08 (Worker E, wave-2 release): all three suites were
// describe.skip with a STALE note. Suites 1-2 assert the live head contract
// and pass against the current code unmodified; suite 3's hardcoded 8-slug
// list had rotted (16 posts now) and is replaced by mechanical parity.
describe("/blog index head", () => {
  it("has canonical pointing at /blog", () => {
    const canonical = blogHead.links.find((l: any) => l.rel === "canonical");
    expect(canonical?.href).toBe(`${APP_ORIGIN}/blog`);
  });

  it("declares og:image and twitter:card", () => {
    const ogImage = blogHead.meta.find((m: any) => m.property === "og:image");
    const twCard = blogHead.meta.find((m: any) => m.name === "twitter:card");
    expect(ogImage?.content).toMatch(/og-default\.jpg/);
    expect(twCard?.content).toBe("summary_large_image");
  });

  it("emits Blog, ItemList and BreadcrumbList JSON-LD", () => {
    const ld = JSON.parse(blogHead.scripts[0].children);
    const types = ld["@graph"].map((g: any) => g["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Blog", "ItemList", "BreadcrumbList"]));
    const itemList = ld["@graph"].find((g: any) => g["@type"] === "ItemList");
    expect(itemList.numberOfItems).toBeGreaterThan(0);
    expect(itemList.itemListElement[0].url).toMatch(/^https:\/\/.*\/blog\//);
  });
});

describe("buildSeoArticleHead", () => {
  const out = buildSeoArticleHead({
    path: "/blog/example",
    title: "Example Post",
    description: "An example.",
    datePublished: "2026-05-20",
    keywords: "example",
  });

  it("has canonical, og:url, og:image, twitter:card", () => {
    expect(out.links.find((l) => l.rel === "canonical")?.href).toBe(`${APP_ORIGIN}/blog/example`);
    const og=out.meta.find(m=>"property" in m && m.property==="og:image");
    expect(og && "content" in og ? og.content : undefined).toMatch(/og-default/);
    const twitter=out.meta.find(m=>"name" in m && m.name==="twitter:card");
    expect(twitter && "content" in twitter ? twitter.content : undefined).toBe(
      "summary_large_image",
    );
  });

  it("emits Article + BreadcrumbList with dateModified and image", () => {
    const ld = JSON.parse(out.scripts[0].children);
    const article = ld["@graph"].find((g: any) => g["@type"] === "Article");
    expect(article.image).toEqual(expect.arrayContaining([expect.stringMatching(/og-default/)]));
    expect(article.dateModified).toBe("2026-05-20");
    expect(article.mainEntityOfPage["@id"]).toBe(`${APP_ORIGIN}/blog/example`);
    const crumbs = ld["@graph"].find((g: any) => g["@type"] === "BreadcrumbList");
    expect(crumbs.itemListElement.map((i: any) => i.name)).toEqual([
      "Home",
      "Blog",
      "Example Post",
    ]);
  });
});

describe("sitemap.xml <-> blog index parity", () => {
  it("includes /blog index", () => {
    expect(STATIC_BLOG_ENTRIES.map((e) => e.path)).toContain("/blog");
  });

  it("every index slug is advertised in the sitemap (no orphan content)", () => {
    const advertised = new Set(sitemapSlugs());
    for (const slug of indexSlugs()) {
      expect(advertised.has(slug)).toBe(true);
    }
  });

  it("every advertised post slug is listed in the index (no orphan sitemap URL)", () => {
    const listed = new Set(indexSlugs());
    for (const slug of sitemapSlugs()) {
      expect(listed.has(slug)).toBe(true);
    }
  });

  it("every advertised post slug keeps its dedicated route file", () => {
    for (const slug of sitemapSlugs()) {
      expect(existsSync(resolve(process.cwd(), `src/routes/blog.${slug}.tsx`))).toBe(true);
    }
  });

  it("ItemList numberOfItems equals the rendered post count", () => {
    const ld = JSON.parse(blogHead.scripts[0].children);
    const itemList = ld["@graph"].find((g: any) => g["@type"] === "ItemList");
    expect(itemList.numberOfItems).toBe(indexSlugs().length);
    expect(itemList.itemListElement).toHaveLength(indexSlugs().length);
  });
});
