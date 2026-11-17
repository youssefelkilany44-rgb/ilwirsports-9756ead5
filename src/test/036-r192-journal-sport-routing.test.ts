import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseJournalSport, inferStaticJournalSport, filterJournalBySport } from "@/lib/journal-sport-filter";

describe("Spec036 R192 /blog sport deep links", () => {
  it("accepts real sport slugs but refuses malicious or unbounded values", () => {
    expect(parseJournalSport("Futsal")).toBe("futsal");
    expect(parseJournalSport("badminton")).toBe("badminton");
    expect(parseJournalSport(["badminton"])).toBeNull();
    expect(parseJournalSport("<script>")).toBeNull();
    expect(parseJournalSport("x".repeat(90))).toBeNull();
    expect(parseJournalSport("padel KL")).toBeNull();
    expect(parseJournalSport(undefined)).toBeNull();
  });
  it("maps only explicit static article sport words; generic guides remain neutral", () => {
    expect(inferStaticJournalSport("best-futsal-courts-kuala-lumpur")).toBe("futsal");
    expect(inferStaticJournalSport("badminton-petaling-jaya-courts")).toBe("badminton");
    expect(inferStaticJournalSport("padel-subang-where-to-play")).toBe("padel");
    expect(inferStaticJournalSport("sunway-pickleball-scene")).toBe("pickleball");
    expect(inferStaticJournalSport("sports-community-malaysia")).toBeNull();
    expect(inferStaticJournalSport("sports-near-me-malaysia")).toBeNull();
  });
  it("filters dynamic and static guide cards without mutating catalog", () => {
    const rows = [
      { slug: "intro", sportSlug: null },
      { slug: "a", sportSlug: "futsal" },
      { slug: "b", sportSlug: "badminton" },
      { slug: "c", sportSlug: "futsal" },
    ];
    expect(filterJournalBySport(rows, "futsal").map(x => x.slug)).toEqual(["a", "c"]);
    expect(filterJournalBySport(rows, "badminton").map(x => x.slug)).toEqual(["b"]);
    expect(filterJournalBySport(rows, null).map(x => x.slug)).toEqual(["intro", "a", "b", "c"]);
    expect(rows).toHaveLength(4);
  });
  it("keeps the original /blog canonical while honoring ?sport and linking to live sessions", () => {
    const source=readFileSync(resolve(process.cwd(),"src/routes/blog.index.tsx"),"utf8");
    expect(source).toContain("validateSearch: (search: Record<string, unknown>): { sport?: string }");
    expect(source).toContain("parseJournalSport(search.sport)");
    expect(source).toContain("Route.useSearch()");
    expect(source).toContain("filterJournalBySport(catalogItems, requestedSport ?? null)");
    expect(source).toContain('links: [{ rel: "canonical", href: `${APP_ORIGIN}/blog` }]');
    expect(source).toContain("Find upcoming games");
    expect(source).toContain("Explore sports clubs");
    expect(source).toContain("View all sports");
    expect(source).not.toContain('rel: "canonical", href: `${APP_ORIGIN}/blog?sport');
  });
});
