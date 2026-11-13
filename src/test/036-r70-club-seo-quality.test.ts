import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isSubstantialClub } from "@/lib/club-seo-substance";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("Spec036 R70: authentic club indexability", () => {
  it("deindexes templated one-member directory listings", () => {
    expect(isSubstantialClub({
      listing_kind: "directory", verified: false, member_count: 1,
      description: "Community Badminton club based in Jakarta. Open to players of all levels — train, play, and connect through ILWIR.",
    })).toBe(false);
  });

  it("deindexes owner-only directory stubs without a description", () => {
    expect(isSubstantialClub({ listing_kind: "directory", member_count: 1, description: "" })).toBe(false);
  });

  it("preserves real scheduled club sessions and tournaments", () => {
    expect(isSubstantialClub({ listing_kind: "directory", member_count: 1, sessionsCount: 1 })).toBe(true);
    expect(isSubstantialClub({ listing_kind: "directory", member_count: 1, tournamentsCount: 1 })).toBe(true);
  });

  it("permits verified, meaningful directory profiles", () => {
    expect(isSubstantialClub({ listing_kind: "directory", verified: true, member_count: 1, description: "Real local community with match details, contact details and authentic venue information verified by ILWIR." })).toBe(true);
  });

  it("keeps distinct well-described directory communities and established real clubs", () => {
    const description = "Our members play regular doubles in a named public venue, gather confirmed participants, and maintain a publicly visible schedule. Coaches teach beginners and help new players follow club safety guidance. The club offers several playing levels and shares actual registration instructions.";
    expect(isSubstantialClub({ listing_kind: "directory", member_count: 5, description })).toBe(true);
    expect(isSubstantialClub({ listing_kind: "community", member_count: 6 })).toBe(true);
    expect(isSubstantialClub({ listing_kind: "community", member_count: 1, description: "A grassroots team that meets every Tuesday for futsal and welcomes first-time players." })).toBe(true);
  });

  it("does not index creator-only community profiles", () => {
    expect(isSubstantialClub({ listing_kind: "community", member_count: 1, description: null })).toBe(false);
  });

  it("uses the same gate in root, locale and sitemap routes", () => {
    for (const path of ["../routes/club.$clubId.tsx", "../routes/$locale.club.$slug.tsx"]) {
      const src = read(path);
      expect(src).toMatch(/isSubstantialClub/);
      expect(src).toMatch(/listing_kind: club/);
      expect(src).toMatch(/verified: club/);
      expect(src).toMatch(/noindex,follow/);
    }
    const sitemap = read("../routes/sitemap-clubs[.]xml.ts");
    expect(sitemap).toContain('from "@/lib/club-seo-substance"');
    expect(sitemap).toContain("isSubstantialClub(c)");
    expect(sitemap).toContain("listing_kind, verified");
  });
});
