// @vitest-environment node
/**
 * Spec 033 Phase B: map composition contracts for the user's 15 annotated
 * screenshots. Static guards supplement (do not replace) real 320/375/493px
 * and provider/browser QA. No login, GPS permission or tile requests.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const map = readFileSync("src/components/sessions/PremiumSessionMap.tsx", "utf8");
const mosques = readFileSync("src/lib/nearest-mosque.functions.ts", "utf8");

describe("033 Phase B — map readability and attribution", () => {
  it("keeps weather details and legally linked attribution outside the pin canvas", () => {
    const canvas = map.indexOf('aria-label={`Live map for ${title}`}');
    const fallback = map.indexOf('data-testid="psm-tile-fallback"');
    const attribution = map.indexOf('data-testid="map-attribution"');
    const conditions = map.indexOf('data-testid="map-weather-summary"');
    const venue = map.indexOf("{/* Venue card — sits BELOW the map");
    expect(canvas).toBeGreaterThan(0);
    expect(fallback).toBeGreaterThan(canvas);
    expect(attribution).toBeGreaterThan(fallback);
    expect(conditions).toBeGreaterThan(attribution);
    expect(venue).toBeGreaterThan(conditions);
    expect(map).toContain("https://www.openstreetmap.org/copyright");
    expect(map).toContain("© OpenStreetMap contributors");
    expect(map).toContain('bg-[#0b1716]');
    expect(map).toContain("data-weather-observed-at={current.observedAt}");
  });

  it("only creates a GPS pin from consented coordinates and animates actual route geometry", () => {
    expect(map).toContain("if (mapInitialized && map && L && qiblaGpsPos)");
    expect(map).toContain('bindTooltip("You · GPS location")');
    expect(map).toContain('if (cancelled || !res?.ok || res.coords.length < 2) return;');
    expect(map).toContain('className: "psm-route"');
    expect(map).toContain("prefers-reduced-motion: reduce");
    expect(map).toContain("Straight-line distance from your location");
  });

  it("draws only provider-verified named mosque markers, default enabled", () => {
    expect(map).toContain("useState(true)");
    expect(map).toContain("if (!hasVenueCoords || !showMosques || !mosques.length) return");
    expect(map).toContain("const ranked = rankNearestMosque(mapped, lat, lng)");
    expect(mosques).toContain("if (typeof mlat !== \"number\" || typeof mlng !== \"number\" || !name) continue;");
    expect(map).toContain("buildVenueDirectionsUrl({");
    expect(map).toContain("Search nearby mosques on Google Maps");
  });

  it("keeps sunset contrast and offers an honest map-side mosque search on directory outage", () => {
    expect(map).toContain('bg-[#12191b]/95');
    expect(map).toContain('data-testid="psm-map-mosque-search"');
    expect(map).toContain('mosquesError && mosques.length === 0');
    expect(map).toContain('results are not verified by ILWIR');
    expect(map).toContain('Find mosques · Google Maps');
  });

  it("uses genuine single-nearest OSM cache records when providers fail, with age and Google directions", () => {
    const card = readFileSync("src/components/sessions/PlayerPrayerCard.tsx", "utf8");
    expect(mosques).toContain("payload: NearestMosqueHit");
    expect(mosques).toContain("previous?.found === true");
    expect(mosques).toContain("stale_since: lastGood.fetched_at");
    expect(mosques).toContain('cache_source: "db"');
    expect(card).toContain('data-testid="nearest-mosque-google-directions"');
    expect(card).toContain('data-testid="nearest-mosque-saved-result"');
    expect(card).toContain("buildVenueDirectionsUrl({");
  });

  it("a refresh invalidates real cache queries instead of only redrawing unchanged data", () => {
    const surface = readFileSync("src/components/sessions/VenuePrayerSurface.tsx", "utf8");
    expect(surface).toContain('qc.invalidateQueries({ queryKey: ["venue-weather"] })');
    expect(surface).toContain('qc.invalidateQueries({ queryKey: ["venue-aqi"] })');
    expect(surface).toContain('qc.invalidateQueries({ queryKey: ["venue-nearest-mosque"] })');
    expect(surface).toContain("Refreshing session conditions");
    expect(surface).toContain("Provider data may still be unavailable");
  });
});
