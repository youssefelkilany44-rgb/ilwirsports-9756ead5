// @vitest-environment happy-dom
/**
 * Session-upgrade Step 3 — the mosque card lists the three closest options,
 * each with its own Navigate action.
 *
 * The card used to be a single link to the nearest masjid, so the other
 * walkable options were invisible unless the visitor opened every map marker.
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

import { rankNearestMosque } from "@/components/sessions/PremiumSessionMap";

const SESSION = { lat: 3.139, lng: 101.6869 };
const SOURCE = "src/components/sessions/PremiumSessionMap.tsx";

describe("nearest-three mosque list", () => {
  it("takes the three closest after session-anchored ranking", () => {
    const mosques = [
      { name: "Far", lat: 3.25, lng: 101.8 },
      { name: "Nearest", lat: 3.1405, lng: 101.6875 },
      { name: "Third", lat: 3.19, lng: 101.73 },
      { name: "Second", lat: 3.16, lng: 101.7 },
    ];
    const ranked = rankNearestMosque(mosques, SESSION.lat, SESSION.lng);
    expect(ranked.slice(0, 3).map((m) => m.name)).toEqual(["Nearest", "Second", "Third"]);
    // The fourth is reachable on the map but not in the short list.
    expect(ranked).toHaveLength(4);
  });

  it("renders one Navigate action per listed mosque", () => {
    const source = readFileSync(SOURCE, "utf8");
    expect(source).toContain("mosques.slice(0, 3)");
    expect(source).toContain("aria-label={`Navigate to ${m.name}`}");
    expect(source).toMatch(/>\s*Navigate\s*</);
    // Each row links out to real directions, not a dead anchor.
    expect(source).toContain("buildVenueDirectionsUrl({");
    expect(source).toContain('target="_blank"');
  });

  it("no longer hides the other options behind one nearest-masjid link", () => {
    const source = readFileSync(SOURCE, "utf8");
    // The old single-link card passed this literal as the venue name.
    expect(source).not.toContain('venueName: "Nearest masjid"');
    expect(source).toContain("Nearest masjids");
  });

  it("keeps the crescent marker glyph on the map layer", () => {
    const source = readFileSync(SOURCE, "utf8");
    expect(source).toContain("☪");
    expect(source).toContain("psm-mosque-divicon");
  });
});
