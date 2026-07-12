/**
 * CI guard: every published-article surface MUST emit Article,
 * BreadcrumbList, FAQPage (when faq present), Organization (publisher),
 * and a non-empty author. Fails the build on regressions.
 */
import { describe, it, expect } from "vitest";
import { buildArticleJsonLd, buildBreadcrumbJsonLd } from "@/lib/seo-jsonld";

describe("Article JSON-LD required fields", () => {
  const a = buildArticleJsonLd({
    url: "https://ilwirsports.app/blog/test",
    title: "Test",
    description: "Desc",
    datePublished: "2026-06-01T00:00:00Z",
    authorName: "ILWIR Editorial",
  });

  it("has Article headline + datePublished + image", () => {
    expect(a["@type"]).toBe("Article");
    expect(a.headline).toBeTruthy();
    expect(a.datePublished).toBeTruthy();
    expect(Array.isArray(a.image) && a.image.length > 0).toBe(true);
  });
  it("has non-empty author with name + url", () => {
    expect((a.author as any).name).toBeTruthy();
    expect((a.author as any).url).toMatch(/^https?:/);
  });
  it("has Organization publisher with logo", () => {
    expect((a.publisher as any)["@type"]).toBe("Organization");
    expect((a.publisher as any).name).toBeTruthy();
    expect((a.publisher as any).logo?.url).toMatch(/^https?:/);
  });
  it("BreadcrumbList has sequential positions", () => {
    const b = buildBreadcrumbJsonLd([
      { name: "Home", url: "https://ilwirsports.app" },
      { name: "Blog", url: "https://ilwirsports.app/blog" },
      { name: "Test", url: "https://ilwirsports.app/blog/test" },
    ]);
    expect(b["@type"]).toBe("BreadcrumbList");
    expect(b.itemListElement.map((i: any) => i.position)).toEqual([1, 2, 3]);
  });
});
