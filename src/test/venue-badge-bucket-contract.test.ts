import { describe, it, expect } from "vitest";
import { classifyVenueBadge, VENUE_BADGE_THRESHOLDS } from "@/lib/venues-utils";

/**
 * Contract tests for venue_badge × session bucket.
 *
 * Each session list bucket (Featured / Trending / Popular / Community / Host /
 * Nearby / Recently Used) feeds `classifyVenueBadge` with a different signal
 * shape. These tests pin the expected badge per bucket so future ranking
 * tweaks don't silently regress the chip rendered on PremiumSessionCard.
 */
const T = VENUE_BADGE_THRESHOLDS;
const baseSeed = { popularity_score: 0, source: "seed" as const, featured: false, verified: false };

describe("venue_badge contract per session bucket", () => {
  it("Featured bucket → 'featured' chip", () => {
    expect(classifyVenueBadge({ ...baseSeed, featured: true, popularity_score: 82 })).toBe(
      "featured",
    );
  });

  it("Trending This Week bucket → 'trending' chip (>= threshold)", () => {
    expect(
      classifyVenueBadge({ ...baseSeed, recent_session_count: T.TRENDING_RECENT_SESSIONS }),
    ).toBe("trending");
  });

  it("Trending bucket below threshold → does NOT show trending", () => {
    expect(
      classifyVenueBadge({ ...baseSeed, recent_session_count: T.TRENDING_RECENT_SESSIONS - 1 }),
    ).not.toBe("trending");
  });

  it("Most Popular bucket → 'popular' chip (high popularity_score)", () => {
    expect(classifyVenueBadge({ ...baseSeed, popularity_score: T.POPULAR_SCORE })).toBe("popular");
  });

  it("Most Popular bucket → 'popular' chip (session_count threshold)", () => {
    expect(classifyVenueBadge({ ...baseSeed, session_count: T.POPULAR_SESSIONS })).toBe("popular");
  });

  it("Community Favorites bucket → 'community' chip", () => {
    expect(classifyVenueBadge({ ...baseSeed, favorite_count: T.COMMUNITY_FAVORITES })).toBe(
      "community",
    );
  });

  it("Host Favorites bucket → 'host' chip for host-created venue", () => {
    expect(classifyVenueBadge({ ...baseSeed, source: "host" })).toBe("host");
  });

  it("Host Favorites bucket → 'host' chip for repeat-host seed venue", () => {
    expect(classifyVenueBadge({ ...baseSeed, repeat_host_count: T.HOST_REPEAT })).toBe("host");
  });

  it("Nearby bucket → no chip when venue has zero signals", () => {
    expect(classifyVenueBadge({ ...baseSeed })).toBeNull();
  });

  it("Recently Used bucket → preserves reputation chip from underlying venue", () => {
    // Recently-used inherits whatever the venue's own signals classify to.
    expect(classifyVenueBadge({ ...baseSeed, popularity_score: 95, session_count: 10 })).toBe(
      "popular",
    );
  });

  it("Priority: Trending beats Popular even at high popularity_score", () => {
    expect(
      classifyVenueBadge({
        ...baseSeed,
        popularity_score: 98,
        recent_session_count: T.TRENDING_RECENT_SESSIONS,
      }),
    ).toBe("trending");
  });

  it("Priority: Community beats Popular when both apply", () => {
    expect(classifyVenueBadge({ ...baseSeed, favorite_count: 10, session_count: 20 })).toBe(
      "community",
    );
  });
});
