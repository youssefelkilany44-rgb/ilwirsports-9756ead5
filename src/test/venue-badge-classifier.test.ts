import { describe, it, expect } from "vitest";
import { classifyVenueBadge } from "@/lib/venues-utils";

describe("classifyVenueBadge", () => {
  const base = { popularity_score: 0, source: "seed" as const };

  it("returns 'trending' when 2+ recent sessions", () => {
    expect(classifyVenueBadge({ ...base, recent_session_count: 2 })).toBe("trending");
  });
  it("returns 'community' when 5+ favorites", () => {
    expect(classifyVenueBadge({ ...base, favorite_count: 5 })).toBe("community");
  });
  it("returns 'popular' when popularity_score >= 90 (e.g. Bukit Jalil)", () => {
    expect(classifyVenueBadge({ ...base, popularity_score: 98 })).toBe("popular");
  });
  it("returns 'popular' when 8+ sessions", () => {
    expect(classifyVenueBadge({ ...base, session_count: 8 })).toBe("popular");
  });
  it("returns 'featured' when DB featured flag is true", () => {
    expect(classifyVenueBadge({ ...base, featured: true, popularity_score: 70 })).toBe("featured");
  });
  it("returns 'featured' when popularity_score >= 80", () => {
    expect(classifyVenueBadge({ ...base, popularity_score: 80 })).toBe("featured");
  });
  it("returns 'host' for host-created venues with no signals", () => {
    expect(classifyVenueBadge({ popularity_score: 0, source: "host" })).toBe("host");
  });
  it("returns null when no signals", () => {
    expect(classifyVenueBadge({ ...base })).toBeNull();
  });
});
