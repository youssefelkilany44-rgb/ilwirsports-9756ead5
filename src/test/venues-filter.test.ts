import { describe, it, expect, beforeEach } from "vitest";
import {
  filterVenuesForSport,
  searchVenues,
  rankVenues,
  isVenueCompatibleWithSport,
  pushRecentVenue,
  loadRecentVenues,
  formatDistance,
  type VenueRow,
} from "@/lib/venues-utils";

const v = (over: Partial<VenueRow>): VenueRow => ({
  id: over.id ?? "v1",
  name: over.name ?? "Venue",
  slug: over.slug ?? "venue",
  address: null,
  city: null,
  state: null,
  lat: null,
  lng: null,
  indoor: false,
  popularity_score: 0,
  image_url: null,
  source: "seed",
  sport_slugs: [],
  ...over,
});

describe("filterVenuesForSport", () => {
  it("returns only venues that include the sport slug", () => {
    const rows = [
      v({ id: "a", sport_slugs: ["football"] }),
      v({ id: "b", sport_slugs: ["badminton"] }),
      v({ id: "c", sport_slugs: ["football", "futsal"] }),
    ];
    expect(filterVenuesForSport(rows, "football").map((r) => r.id)).toEqual(["a", "c"]);
  });

  it("returns all when sport is null", () => {
    const rows = [v({ id: "a" }), v({ id: "b" })];
    expect(filterVenuesForSport(rows, null).length).toBe(2);
  });
});

describe("searchVenues", () => {
  it("matches name, city, and sport tags", () => {
    const rows = [
      v({ id: "a", name: "Footballhub Puchong", city: "Puchong", sport_slugs: ["football"] }),
      v({ id: "b", name: "Setia Hall", city: "Shah Alam", sport_slugs: ["badminton"] }),
    ];
    expect(searchVenues(rows, "puchong").map((r) => r.id)).toEqual(["a"]);
    expect(searchVenues(rows, "badminton").map((r) => r.id)).toEqual(["b"]);
    expect(searchVenues(rows, "setia").map((r) => r.id)).toEqual(["b"]);
    expect(searchVenues(rows, "").length).toBe(2);
  });
});

describe("rankVenues", () => {
  it("sorts by distance when geo is provided", () => {
    const rows = [
      v({ id: "far", lat: 5, lng: 100, popularity_score: 99 }),
      v({ id: "near", lat: 3.14, lng: 101.69, popularity_score: 1 }),
    ];
    const sorted = rankVenues(rows, { lat: 3.14, lng: 101.69 });
    expect(sorted[0].id).toBe("near");
    expect(sorted[0].distance_km).toBeLessThan(1);
  });

  it("sorts by popularity then name when no geo", () => {
    const rows = [
      v({ id: "a", name: "Alpha", popularity_score: 50 }),
      v({ id: "b", name: "Bravo", popularity_score: 80 }),
      v({ id: "c", name: "Charlie", popularity_score: 50 }),
    ];
    const sorted = rankVenues(rows, null);
    expect(sorted.map((r) => r.id)).toEqual(["b", "a", "c"]);
  });
});

describe("isVenueCompatibleWithSport", () => {
  it("rejects mismatched sport", () => {
    expect(
      isVenueCompatibleWithSport({ sport_slugs: ["badminton"] }, "football"),
    ).toBe(false);
    expect(
      isVenueCompatibleWithSport({ sport_slugs: ["football", "futsal"] }, "football"),
    ).toBe(true);
    expect(isVenueCompatibleWithSport(null, "football")).toBe(false);
    expect(isVenueCompatibleWithSport({ sport_slugs: ["football"] }, null)).toBe(false);
  });
});

describe("recents store", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("caps at 5 and dedups by id", () => {
    let list = loadRecentVenues();
    for (let i = 0; i < 7; i++) {
      list = pushRecentVenue(
        {
          id: `v${i}`,
          name: `V${i}`,
          city: null,
          address: null,
          lat: 0,
          lng: 0,
          sport_slugs: ["football"],
          saved_at: Date.now(),
        },
        list,
      );
    }
    expect(list.length).toBe(5);
    // Re-pushing existing id moves to top, no duplicate
    list = pushRecentVenue(
      {
        id: "v3",
        name: "V3",
        city: null,
        address: null,
        lat: 0,
        lng: 0,
        sport_slugs: ["football"],
        saved_at: Date.now(),
      },
      list,
    );
    expect(list.length).toBe(5);
    expect(list[0].id).toBe("v3");
  });
});

describe("formatDistance", () => {
  it("formats meters under 1km, decimals under 10km, integers otherwise", () => {
    expect(formatDistance(0.4)).toBe("400 m");
    expect(formatDistance(2.456)).toBe("2.5 km");
    expect(formatDistance(42)).toBe("42 km");
    expect(formatDistance(null)).toBeNull();
  });
});
