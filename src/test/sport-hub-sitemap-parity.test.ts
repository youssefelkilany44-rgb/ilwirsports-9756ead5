import { describe, it, expect } from "vitest";
import { isCityHubIndexable } from "@/lib/sport-hub-indexable";
import { citySurvivesCoverageFilter } from "@/lib/sports-hub.functions";

/**
 * A city is in sitemap-sports.xml if and only if its page is indexable.
 *
 * Every defect of this shape has been two places holding the same rule and
 * drifting: a sitemap submitting noindexed posts, sport-city pages submitted
 * while noindexed, dead locale cards. The sitemap and the city page now call
 * one function, and this asserts the two answers can never disagree again.
 */
describe("sitemap-sports coverage agrees with the city page robots tag", () => {
  it("a city is in the sitemap if and only if its page is indexable", () => {
    for (const sessions of [0, 1, 2]) {
      for (const clubs of [0, 1, 2, 3]) {
        const indexable = isCityHubIndexable({ sessions, clubs });
        const inSitemap = citySurvivesCoverageFilter({ sessions, clubs });
        expect(inSitemap).toBe(indexable);
      }
    }
  });

  it("one club and no sessions is neither indexable nor submitted", () => {
    // /sports/football/kuala-lumpur and /sports/football/wangsa-maju: one
    // seeded club, no sessions, identical 1,503-word pages (2026-12-14).
    expect(isCityHubIndexable({ sessions: 0, clubs: 1 })).toBe(false);
    expect(citySurvivesCoverageFilter({ sessions: 0, clubs: 1 })).toBe(false);
  });

  it("a real session or a second substantial club promotes the city again", () => {
    expect(citySurvivesCoverageFilter({ sessions: 1, clubs: 0 })).toBe(true);
    expect(citySurvivesCoverageFilter({ sessions: 0, clubs: 2 })).toBe(true);
  });
});
