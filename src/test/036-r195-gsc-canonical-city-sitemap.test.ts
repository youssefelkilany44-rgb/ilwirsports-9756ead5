import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isSubstantialClub } from "@/lib/club-seo-substance";
import { isCityHubIndexable } from "@/lib/sport-hub-indexable";
const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");

describe("Spec036 R195: GSC nested canonical and city sitemap recovery", () => {
  it("does not elevate one-member template directory clubs", () => {
    const stub = { listing_kind: "directory", verified: false, member_count: 1,
      description: "Community Badminton club based in Jakarta. Open to players of all levels - train and play through ILWIR." };
    expect(isSubstantialClub(stub)).toBe(false);
    expect(isCityHubIndexable({ sessions: 0, clubs: Number(isSubstantialClub(stub)), cityScopedArticles: 0 })).toBe(false);
    expect(isCityHubIndexable({ sessions: 1, clubs: 0, cityScopedArticles: 0 })).toBe(true);
    // Changed December 2026: a city-scoped article no longer makes a city hub
    // indexable on its own. Pages that open with "0 upcoming sessions, 0 clubs"
    // read as doorway pages to a reviewer regardless of the article below.
    expect(isCityHubIndexable({ sessions: 0, clubs: 0, cityScopedArticles: 1 })).toBe(false);
    // Changed 14 December 2026: one club and no sessions is a directory
    // record, not inventory. /sports/football/kuala-lumpur and
    // /sports/football/wangsa-maju sat at exactly this count and were the
    // two URLs the sitemap submitted while their pages said noindex.
    expect(isCityHubIndexable({ sessions: 0, clubs: 1, cityScopedArticles: 0 })).toBe(false);
    expect(isCityHubIndexable({ sessions: 0, clubs: 2, cityScopedArticles: 0 })).toBe(true);
  });
  it("uses the shared first-party club gate in city head and sports sitemap", () => {
    const code = read("../lib/sports-hub.functions.ts");
    expect(code).toContain('import { isSubstantialClub } from "@/lib/club-seo-substance"');
    expect(code).toContain("clubs: clubs.filter((club) => isSubstantialClub(club)).length");
    expect(code).toContain("for (const c of (clubs ?? []).filter((club) => isSubstantialClub(club)))");
    expect(code).toContain("member_count, description, listing_kind, verified");
    expect(read("../routes/sitemap-sports[.]xml.ts")).toContain("listSportHubCoverage");
    expect(read("../routes/sports.$sport.$city.tsx")).toContain("indexable === false");
  });
  it("gives the nested city page sole ownership of its canonical", () => {
    const parent = read("../routes/sports.$sport.tsx");
    const child = read("../routes/sports.$sport.$city.tsx");
    const root = read("../routes/__root.tsx");
    expect(parent).not.toContain('links: [{ rel: "canonical", href: url }]');
    expect(root).toContain('String(last?.routeId ?? "") === "/sports/$sport"');
    expect(root).toContain('"https://ilwirsports.app" + raw');
    expect(child).toContain('links: [{ rel: "canonical", href: url }]');
  });
});

