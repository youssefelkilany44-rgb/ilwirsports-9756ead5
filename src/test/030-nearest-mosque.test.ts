// @vitest-environment happy-dom
/**
 * 030 T031 — nearest mosque is anchored to the SESSION and unavailable is not
 * the same as empty.
 *
 * `rankNearestMosque` and `isUnavailableResult` are pure helpers exported by
 * PremiumSessionMap so the selection and the honesty rule can be tested without
 * mounting Leaflet or hitting Overpass.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(async () => ({ sent: 0 })),
}));
vi.mock("@/lib/prayer-canonical", () => ({
  getCanonicalPrayerTimes: vi.fn(async () => {
    throw new Error("offline");
  }),
}));
vi.mock("@/lib/nearest-mosque.functions", () => ({
  listNearbyMosques: vi.fn(async () => ({ mosques: [] })),
}));
vi.mock("@/lib/leaflet-resize", () => ({
  attachResizeListeners: () => () => {},
  createInvalidator: () => () => {},
  installModalLock: () => () => {},
}));
vi.mock("@/lib/map/tile-provider", () => ({ createBaseLayer: () => ({ addTo: () => {} }) }));
vi.mock("leaflet", () => {
  const map = {
    setView() {
      return this;
    },
    on() {
      return this;
    },
    remove() {},
    flyTo() {},
  };
  return { default: { map: () => map, divIcon: () => ({}), marker: () => ({ addTo: () => {} }) } };
});

import {
  isUnavailableResult,
  rankNearestMosque,
} from "@/components/sessions/PremiumSessionMap";

// Kuala Lumpur session venue.
const SESSION = { lat: 3.139, lng: 101.6869 };

describe("030 T031 — nearest mosque and unavailable honesty", () => {
  it("ranks by distance from the SESSION, not by provider order", () => {
    const mosques = [
      { name: "Far", lat: 3.2, lng: 101.75 },
      { name: "Nearest", lat: 3.1405, lng: 101.6875 },
      { name: "Middle", lat: 3.16, lng: 101.7 },
    ];
    const ranked = rankNearestMosque(mosques, SESSION.lat, SESSION.lng);
    expect(ranked.map((m) => m.name)).toEqual(["Nearest", "Middle", "Far"]);
    expect(ranked[0].distanceKm).toBeLessThan(ranked[1].distanceKm);
    expect(ranked.every((m) => Number.isFinite(m.distanceKm))).toBe(true);
  });

  it("returns nothing for invalid session coordinates instead of fabricating an origin", () => {
    expect(rankNearestMosque([{ lat: 3.1, lng: 101.6 }], Number.NaN, 101.6)).toEqual([]);
    expect(rankNearestMosque([{ lat: 3.1, lng: 101.6 }], 3.1, Number.POSITIVE_INFINITY)).toEqual(
      [],
    );
    expect(rankNearestMosque(null as unknown as [], 3.1, 101.6)).toEqual([]);
  });

  it("drops entries with non-finite coordinates", () => {
    const ranked = rankNearestMosque(
      [
        { name: "Good", lat: 3.14, lng: 101.69 },
        { name: "Broken", lat: Number.NaN, lng: 101.69 },
      ],
      SESSION.lat,
      SESSION.lng,
    );
    expect(ranked.map((m) => m.name)).toEqual(["Good"]);
  });

  it("treats a provider failure as unavailable, never as a genuine empty result", () => {
    expect(isUnavailableResult(null)).toBe(true);
    expect(isUnavailableResult(undefined)).toBe(true);
    expect(isUnavailableResult({ reason: "unavailable" })).toBe(true);
    expect(isUnavailableResult({ mosques: "nope" })).toBe(true);
    // A real empty result is honest and must render as empty, not as an error.
    expect(isUnavailableResult({ mosques: [] })).toBe(false);
    expect(isUnavailableResult({ mosques: [{ lat: 3.1, lng: 101.6 }] })).toBe(false);
  });

  it("keeps mosque markers on the Leaflet layer and the session-anchored ranking wired in", () => {
    const source = readFileSync("src/components/sessions/PremiumSessionMap.tsx", "utf8");
    expect(source).toContain("mosqueLayerRef");
    expect(source).toContain("L.marker(");
    expect(source).toContain("rankNearestMosque(mapped, lat, lng)");
    expect(source).toContain("isUnavailableResult(res)");
    // The automatic bearing must not require a sensor gesture.
    expect(source).toContain("navigator.geolocation.getCurrentPosition(");
    expect(source).toContain("qiblaBearingDeg(la, ln)");
  });
});
