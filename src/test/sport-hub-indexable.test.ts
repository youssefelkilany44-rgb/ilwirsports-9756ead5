import { describe, it, expect } from "vitest";
import { isCityHubIndexable, NOINDEX_FOLLOW } from "@/lib/sport-hub-indexable";

describe("isCityHubIndexable — thin/duplicate city-hub guard", () => {
  it("indexes a hub with real upcoming sessions", () => {
    expect(isCityHubIndexable({ sessions: 3, clubs: 0, cityScopedArticles: 0 })).toBe(true);
  });

  it("indexes a hub with real clubs", () => {
    expect(isCityHubIndexable({ sessions: 0, clubs: 2, cityScopedArticles: 0 })).toBe(true);
  });

  it("does NOT index a hub whose only support is a city-scoped article", () => {
    // Changed December 2026. Articles used to keep a city hub indexable, which
    // left pages like /sports/futsal/kuala-lumpur in the index while they opened
    // with "0 upcoming futsal sessions, 0 clubs and local guides in Kuala
    // Lumpur". A reviewer reads that line before any article, so the article
    // cannot carry the URL on its own. The page still renders for readers.
    expect(isCityHubIndexable({ sessions: 0, clubs: 0, cityScopedArticles: 1 })).toBe(false);
  });

  it("ignores the legacy cityScopedArticles field entirely", () => {
    expect(isCityHubIndexable({ sessions: 0, clubs: 0, cityScopedArticles: 9 })).toBe(false);
    expect(isCityHubIndexable({ sessions: 1, clubs: 0, cityScopedArticles: 0 })).toBe(true);
  });

  it("does NOT index a hub backed only by city-less national articles", () => {
    // This is the duplicate-content case: cityScopedArticles is 0 because the
    // only articles present had no city and leak into every city hub.
    expect(isCityHubIndexable({ sessions: 0, clubs: 0, cityScopedArticles: 0 })).toBe(false);
  });

  it("exposes the robots value crawlers should receive for a thin hub", () => {
    expect(NOINDEX_FOLLOW).toBe("noindex, follow");
  });
});

