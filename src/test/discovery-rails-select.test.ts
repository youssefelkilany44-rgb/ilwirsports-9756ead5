import { describe, it, expect } from "vitest";
import { selectTrendingClubs, MIN_TRENDING_CLUB_MEMBERS } from "@/lib/discovery-rails-select";

/**
 * Discovered live: the public "Trending clubs" rail on /discover surfaced a
 * single-member junk club (a name that was just a repeated character) to guests
 * and crawlers. The rail must require real traction (founder + ≥1 joiner).
 */
type Club = { slug: string; member_count?: number | null };

describe("selectTrendingClubs", () => {
  it("drops single-member (founder-only) and junk clubs from the public rail", () => {
    const clubs: Club[] = [
      { slug: "kl-swim", member_count: 2 },
      { slug: "klllllll-junk", member_count: 1 },
      { slug: "solo-seed", member_count: 1 },
    ];
    const out = selectTrendingClubs(clubs, 6).map((c) => c.slug);
    expect(out).toEqual(["kl-swim"]);
    expect(out).not.toContain("klllllll-junk");
  });

  it("treats null/undefined member_count as zero (excluded)", () => {
    const clubs: Club[] = [{ slug: "a", member_count: null }, { slug: "b" }, { slug: "c", member_count: 3 }];
    expect(selectTrendingClubs(clubs, 6).map((c) => c.slug)).toEqual(["c"]);
  });

  it("respects the limit after filtering", () => {
    const clubs: Club[] = Array.from({ length: 10 }, (_, i) => ({
      slug: `c${i}`,
      member_count: 5,
    }));
    expect(selectTrendingClubs(clubs, 6)).toHaveLength(6);
  });

  it("keeps every qualifying club when under the limit", () => {
    const clubs: Club[] = [
      { slug: "a", member_count: 2 },
      { slug: "b", member_count: 9 },
    ];
    expect(selectTrendingClubs(clubs, 6)).toHaveLength(2);
  });

  it("uses a sane default threshold (founder + at least one joiner)", () => {
    expect(MIN_TRENDING_CLUB_MEMBERS).toBeGreaterThanOrEqual(2);
  });
});
