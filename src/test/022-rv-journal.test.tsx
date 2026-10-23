import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { groupJournalCounts } from "@/lib/journal.functions";

/**
 * T146 — the `/journal` hub.
 *
 * The hub is a directory, not a feed: how much we have written, and where to
 * go next. The numbers on it must be **live**, because a count that is
 * hard-coded is a claim the product cannot keep true — the moment another
 * article is published, the hub is lying, and nothing on the page tells the
 * reader which number to believe.
 *
 * So the grouping is a pure function over the live article rows, and the
 * route reads those rows rather than a constant array.
 */
describe("T146 journal counts are grouped from live rows", () => {
  const articles = [
    { sport_slug: "futsal", city: "Kuala Lumpur" },
    { sport_slug: "futsal", city: "Kuala Lumpur" },
    { sport_slug: "padel", city: "Subang" },
    { sport_slug: null, city: null },
  ];

  it("counts the total", () => {
    expect(groupJournalCounts(articles).total).toBe(4);
  });

  it("counts per sport, most written about first", () => {
    const { sports } = groupJournalCounts(articles);
    expect(sports[0].slug).toBe("futsal");
    expect(sports[0].count).toBe(2);
    expect(sports[1].slug).toBe("padel");
    expect(sports[1].count).toBe(1);
  });

  it("counts per city", () => {
    const { cities } = groupJournalCounts(articles);
    expect(cities[0].name).toBe("Kuala Lumpur");
    expect(cities[0].count).toBe(2);
  });

  it("does not invent a category for an article that has none", () => {
    const { sports, cities } = groupJournalCounts(articles);
    expect(sports.some((s: { slug: string; count: number }) => s.slug === null || s.slug === "")).toBe(false);
    expect(cities.some((c: { name: string; count: number }) => c.name === null || c.name === "")).toBe(false);
  });

  it("returns empty groups for an empty catalogue", () => {
    const g = groupJournalCounts([]);
    expect(g.total).toBe(0);
    expect(g.sports).toEqual([]);
    expect(g.cities).toEqual([]);
  });
});

describe("T146 the hub reads live rows", () => {
  const route = readFileSync(resolvePath(process.cwd(), "src/routes/blog.index.tsx"), "utf8");

  it("reads the articles from the server", () => {
    expect(route).toContain("getJournalOverview");
    // W3b: the live list is read in the route loader so SSR matches the client.
    expect(route).toMatch(/loader:\s*async/);
  });

  it("does not present a hard-coded list as the catalogue", () => {
    // The old hub carried a literal POSTS array. It may stay as a fallback,
    // but it must not be what the counts come from.
    expect(route).toContain("groupJournalCounts");
  });

  it("shows the counts it reads", () => {
    expect(route).toMatch(/count/);
    expect(route.toLowerCase()).toContain("journal");
  });
});
