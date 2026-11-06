import { describe, expect, it } from "vitest";
import { normaliseNearbyMosques, type OverpassElement } from "@/lib/nearest-mosque.functions";

describe("nearest mosque data honesty", () => {
  const unnamed: OverpassElement = {
    type: "node",
    id: 101,
    lat: 3.14,
    lon: 101.69,
    tags: { amenity: "place_of_worship", religion: "muslim" },
  };

  it("returns an honest empty list when OSM has no named mosque", () => {
    expect(normaliseNearbyMosques([unnamed], 3.139, 101.6869, 12)).toEqual([]);
  });

  it("keeps a real OSM name and omits only unnamed elements", () => {
    const named: OverpassElement = {
      ...unnamed,
      id: 102,
      tags: { ...unnamed.tags, name: "Masjid Al-Ikhlas" },
    };
    expect(normaliseNearbyMosques([unnamed, named], 3.139, 101.6869, 12)).toMatchObject([
      { name: "Masjid Al-Ikhlas", osm_url: "https://www.openstreetmap.org/node/102" },
    ]);
  });

  it("deduplicates verified relation/place records and keeps OSM identity", () => {
    const mosque: OverpassElement = {
      type: "relation",
      id: 2026,
      center: { lat: 3.14, lon: 101.69 },
      tags: { name: "Masjid As-Salam", building: "mosque" },
    };
    const found = normaliseNearbyMosques([mosque, mosque, unnamed], 3.139, 101.6869, 12);
    expect(found).toMatchObject([
      { name: "Masjid As-Salam", osm_url: "https://www.openstreetmap.org/relation/2026" },
    ]);
  });

  it("fails the old fabricated-label behavior as a negative control", () => {
    const result = normaliseNearbyMosques([unnamed], 3.139, 101.6869, 12);
    expect(result.some((mosque) => mosque.name === "Mosque")).toBe(false);
  });
});
