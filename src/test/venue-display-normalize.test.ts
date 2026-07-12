import { describe, it, expect } from "vitest";
import { normalizeVenueBadge, normalizeVenueSocial, normalizeVenueMeta } from "@/lib/venue-display";

describe("normalizeVenueBadge", () => {
  it("passes known kinds through", () => {
    for (const k of ["trending", "popular", "featured", "community", "host", "verified"] as const) {
      expect(normalizeVenueBadge(k)).toBe(k);
    }
  });
  it("collapses unknown/invalid values to null", () => {
    expect(normalizeVenueBadge(undefined)).toBeNull();
    expect(normalizeVenueBadge(null)).toBeNull();
    expect(normalizeVenueBadge("bogus")).toBeNull();
    expect(normalizeVenueBadge(42)).toBeNull();
    expect(normalizeVenueBadge({})).toBeNull();
  });
});

describe("normalizeVenueSocial", () => {
  it("returns null when all signals are absent or zero", () => {
    expect(normalizeVenueSocial(null)).toBeNull();
    expect(normalizeVenueSocial({})).toBeNull();
    expect(
      normalizeVenueSocial({ session_count: 0, favorite_count: 0, recent_session_count: 0 }),
    ).toBeNull();
  });
  it("coerces string counts and keeps positives", () => {
    expect(normalizeVenueSocial({ session_count: "3" })).toEqual({
      session_count: 3,
      favorite_count: 0,
      recent_session_count: 0,
    });
  });
  it("rejects negative or malformed inputs by collapsing to null", () => {
    expect(normalizeVenueSocial({ session_count: -1 })).toBeNull();
    expect(normalizeVenueSocial("nope")).toBeNull();
  });
});

describe("normalizeVenueMeta", () => {
  it("normalizes both fields independently", () => {
    expect(
      normalizeVenueMeta({ venue_badge: "bogus", venue_social: { favorite_count: 5 } }),
    ).toEqual({
      badge: null,
      social: { session_count: 0, favorite_count: 5, recent_session_count: 0 },
    });
  });
});
