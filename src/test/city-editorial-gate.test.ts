// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  CITY_EDITORIAL_MIN_WORDS,
  buildDataDrivenCityLandingHead,
  hasCitySeoContent,
  stripMarkupWordCount,
} from "@/lib/city-seo-content";
import { CITY_PAGES } from "@/content/city-pages";
import { CONDITIONAL_LEGACY_CITY_PAGES, resolveLegacyCitySitemapEntries } from "@/lib/sitemap-legacy-city-policy";
import { STATIC_PAGE_ENTRIES } from "@/lib/sitemap-shared";

const EMPTY = { summary: { count: 0, priceRanges: [] }, sessions: [], clubs: [], tournaments: [], profiles: [] };
const FOUR = [
  "/badminton-kuala-lumpur",
  "/badminton-petaling-jaya",
  "/football-kuala-lumpur",
  "/futsal-kuala-lumpur",
];
const meta = (head: ReturnType<typeof buildDataDrivenCityLandingHead>, name: string) =>
  (head.meta as Array<{ name?: string; content?: string }>).find((m) => m.name === name)?.content;

describe("city editorial indexing gate", () => {
  it("requires 550 stripped words", () => {
    expect(CITY_EDITORIAL_MIN_WORDS).toBe(550);
  });

  it("counts words after stripping frontmatter, markdown, links and HTML", () => {
    const md = "---\ntitle: x\n---\n## Hi [there](https://a.example/b) <b>you</b>\n\n| a | b |\n| --- | --- |\n- one **two**";
    expect(stripMarkupWordCount(md)).toBe(7);
    expect(stripMarkupWordCount("")).toBe(0);
  });

  it("passes exactly the four editorial city pages with no live content", () => {
    const passing = CONDITIONAL_LEGACY_CITY_PAGES.map((p) => p.path)
      .filter((path) => hasCitySeoContent(EMPTY, path))
      .sort();
    expect(passing).toEqual(FOUR);
    expect(Object.keys(CITY_PAGES).sort()).toEqual(FOUR);
    for (const path of FOUR) {
      expect(stripMarkupWordCount(CITY_PAGES[path]?.body_md ?? "")).toBeGreaterThanOrEqual(550);
    }
  });

  it("does not pass without a path, on an unknown path, or on a locale twin", () => {
    expect(hasCitySeoContent(EMPTY)).toBe(false);
    expect(hasCitySeoContent(EMPTY, "/football-johor")).toBe(false);
    expect(hasCitySeoContent(EMPTY, "/en-my/futsal-kuala-lumpur")).toBe(false);
    expect(hasCitySeoContent(null, "/padel-subang")).toBe(false);
  });

  it("uses the entry's description and stays indexable; other paths keep the session sentence", () => {
    const head = buildDataDrivenCityLandingHead({
      path: "/futsal-kuala-lumpur", title: "t", sport: "Futsal", city: "Kuala Lumpur", data: EMPTY,
    });
    expect(meta(head, "description")).toBe(CITY_PAGES["/futsal-kuala-lumpur"]?.meta_description);
    expect(meta(head, "robots")).toBeUndefined();
    const other = buildDataDrivenCityLandingHead({
      path: "/football-johor", title: "t", sport: "Football", city: "Johor", data: EMPTY,
    });
    expect(meta(other, "description")).toContain("No upcoming public football sessions");
    expect(meta(other, "robots")).toBe("noindex, follow");
  });

  it("lists the four pages in the pages sitemap with hreflang alternates, and no other empty city", async () => {
    const rows = await resolveLegacyCitySitemapEntries(STATIC_PAGE_ENTRIES, async () => EMPTY);
    const gated = new Set<string>(CONDITIONAL_LEGACY_CITY_PAGES.map((p) => p.path));
    expect(rows.filter((r) => gated.has(r.path)).map((r) => r.path).sort()).toEqual(FOUR);
    for (const path of FOUR) {
      const langs = rows.find((r) => r.path === path)?.alternates?.map((a) => a.hrefLang).sort();
      expect(langs).toEqual(["en-MY", "ms-MY", "x-default"]);
    }
  });
});
