/**
 * SEO phase 1: internal links must never point at 404/410/noindex locale
 * sport-city pages (GSC 2026-12-07: 137 dead links from /markets alone).
 */
import { describe, expect, it } from "vitest";
import { isIndexableSportCityLink, type IndexableSportCityLink } from "@/lib/seo-indexable-links";
import { noindexEmptyCityPage } from "@/lib/city-seo-content";

const LINKS: IndexableSportCityLink[] = [
  { sportSlug: "futsal", citySlug: "kuala-lumpur", country: "MY" },
  { sportSlug: "football", citySlug: "london", country: "GB" },
];

describe("isIndexableSportCityLink", () => {
  it("links only content-backed triples", () => {
    expect(isIndexableSportCityLink(LINKS, "futsal", "kuala-lumpur", "MY")).toBe(true);
    expect(isIndexableSportCityLink(LINKS, "futsal", "ipoh", "MY")).toBe(false);
    expect(isIndexableSportCityLink(LINKS, "football", "cairo", "EG")).toBe(false);
  });
  it("never links a city into another market's locale", () => {
    expect(isIndexableSportCityLink(LINKS, "futsal", "kuala-lumpur", "KW")).toBe(false);
    expect(isIndexableSportCityLink(LINKS, "football", "london", "MY")).toBe(false);
  });
  it("is case-insensitive on slugs", () => {
    expect(isIndexableSportCityLink(LINKS, "Futsal", "Kuala-Lumpur", "MY")).toBe(true);
  });
  it("degrades to zero links on an empty set (never fabricates)", () => {
    expect(isIndexableSportCityLink([], "futsal", "kuala-lumpur", "MY")).toBe(false);
  });
});

describe("noindexEmptyCityPage hreflang hygiene", () => {
  const head = {
    meta: [{ title: "Futsal in Ipoh" }],
    links: [
      { rel: "canonical", href: "https://ilwirsports.app/en-my/futsal-ipoh" },
      { rel: "alternate", hrefLang: "ms-MY", href: "https://ilwirsports.app/ms-my/futsal-ipoh" },
      { rel: "alternate", hrefLang: "x-default", href: "https://ilwirsports.app/futsal-ipoh" },
    ],
  };
  it("strips hreflang alternates on a noindex thin page but keeps canonical", () => {
    const out = noindexEmptyCityPage(head, false);
    expect(out.meta).toContainEqual({ name: "robots", content: "noindex, follow" });
    expect(out.links).toEqual([
      { rel: "canonical", href: "https://ilwirsports.app/en-my/futsal-ipoh" },
    ]);
  });
  it("keeps alternates untouched when the page has content", () => {
    const out = noindexEmptyCityPage(head, true);
    expect(out.links).toHaveLength(3);
    expect(out.meta).not.toContainEqual({ name: "robots", content: "noindex, follow" });
  });
});
