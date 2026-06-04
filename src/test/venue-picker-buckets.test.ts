import { describe, it, expect } from "vitest";
import { computeVenueBuckets } from "@/lib/venue-picker-buckets";
import type { VenueRow } from "@/lib/venues-utils";

// Minimal venue factory — only the fields the bucket logic reads.
const v = (id: string, over: Partial<VenueRow> = {}): VenueRow => ({
  id,
  name: id,
  slug: id,
  address: null,
  city: null,
  state: null,
  country: null,
  lat: null,
  lng: null,
  indoor: false,
  popularity_score: 0,
  image_url: null,
  source: "seed",
  sport_slugs: [],
  distance_km: null,
  featured: false,
  verified: false,
  session_count: 0,
  booking_count: 0,
  attendance_count: 0,
  favorite_count: 0,
  recent_session_count: 0,
  repeat_host_count: 0,
  ...over,
});

describe("computeVenueBuckets — distinct ordering contract", () => {
  // A fixture with venues that each "win" a different signal so we can
  // verify each bucket sorts by its own key and the cascade excludes dupes.
  const fixture: VenueRow[] = [
    v("trend-1", { recent_session_count: 9, session_count: 50, favorite_count: 50 }),
    v("trend-2", { recent_session_count: 5 }),
    v("trend-3", { recent_session_count: 2 }),
    v("comm-1", { favorite_count: 30 }),
    v("comm-2", { favorite_count: 10 }),
    v("feat-1", { featured: true, popularity_score: 75 }),
    v("feat-2", { featured: false, popularity_score: 90 }),
    v("host-1", { source: "host", repeat_host_count: 5, session_count: 3 }),
    v("host-2", { source: "host", repeat_host_count: 2, session_count: 8 }),
    v("pop-1", { session_count: 12, popularity_score: 10 }),
    v("pop-2", { session_count: 6, popularity_score: 50 }),
    v("longtail", { popularity_score: 5 }),
  ];

  it("trending sorts by recent_session_count desc", () => {
    const b = computeVenueBuckets(fixture);
    expect(b.trending.map((x) => x.id)).toEqual(["trend-1", "trend-2", "trend-3"]);
  });

  it("community favourites sort by favorite_count desc and exclude trending", () => {
    const b = computeVenueBuckets(fixture);
    expect(b.community.map((x) => x.id)).toEqual(["comm-1", "comm-2"]);
    expect(b.community.find((x) => x.id === "trend-1")).toBeUndefined();
  });

  it("featured prioritises the featured flag, then popularity_score", () => {
    const b = computeVenueBuckets(fixture);
    expect(b.featured.map((x) => x.id)).toEqual(["feat-1", "feat-2"]);
  });

  it("host favourites sort by repeat_host_count desc", () => {
    const b = computeVenueBuckets(fixture);
    expect(b.host.map((x) => x.id)).toEqual(["host-1", "host-2"]);
  });

  it("popular sorts by session_count desc, then popularity_score", () => {
    const b = computeVenueBuckets(fixture);
    expect(b.popular.map((x) => x.id)).toEqual(["pop-1", "pop-2"]);
  });

  it("each bucket returns a DISTINCT venue set (no overlap)", () => {
    const b = computeVenueBuckets(fixture);
    const sets = [b.trending, b.community, b.featured, b.host, b.popular];
    const all = sets.flat().map((x) => x.id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("each bucket returns a DISTINCT ordering (no two buckets share the same id sequence)", () => {
    const b = computeVenueBuckets(fixture);
    const fingerprints = [
      b.trending.map((x) => x.id).join("|"),
      b.community.map((x) => x.id).join("|"),
      b.featured.map((x) => x.id).join("|"),
      b.host.map((x) => x.id).join("|"),
      b.popular.map((x) => x.id).join("|"),
    ].filter(Boolean);
    expect(new Set(fingerprints).size).toBe(fingerprints.length);
  });

  it("excludedIds (favorites/recents) drops venues from every bucket", () => {
    const b = computeVenueBuckets(fixture, {
      excludedIds: new Set(["trend-1", "comm-1", "feat-1", "host-1", "pop-1"]),
    });
    expect(b.trending.map((x) => x.id)).not.toContain("trend-1");
    expect(b.community.map((x) => x.id)).not.toContain("comm-1");
    expect(b.featured.map((x) => x.id)).not.toContain("feat-1");
    expect(b.host.map((x) => x.id)).not.toContain("host-1");
    expect(b.popular.map((x) => x.id)).not.toContain("pop-1");
  });

  it("nearby fills only when geo=true and within 25km", () => {
    const rows = [
      v("near-a", { distance_km: 2 }),
      v("near-b", { distance_km: 30 }),
    ];
    expect(computeVenueBuckets(rows, { geo: false }).nearby).toEqual([]);
    const withGeo = computeVenueBuckets(rows, { geo: true });
    expect(withGeo.nearby.map((x) => x.id)).toEqual(["near-a"]);
  });

  it("regression: no signals at all → buckets are all empty (no silent fallback to identical lists)", () => {
    const rows = [v("a"), v("b"), v("c")];
    const b = computeVenueBuckets(rows);
    expect(b.trending).toEqual([]);
    expect(b.community).toEqual([]);
    expect(b.featured).toEqual([]);
    expect(b.host).toEqual([]);
    expect(b.popular).toEqual([]);
  });
});
