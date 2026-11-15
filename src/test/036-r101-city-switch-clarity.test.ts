import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deriveMapBrowseLocation } from "@/lib/map/map-location-ui";
const route = readFileSync("src/routes/sessions.map.tsx", "utf8");

describe("Spec036 R101 G5 city/GPS browsing controls", () => {
  it("describes the selected region when GPS was denied", () => {
    expect(deriveMapBrowseLocation({ label: "Kuala Lumpur", source: "region" }, null))
      .toEqual({ shownBrowsePlace: "Kuala Lumpur", browsingByGps: false });
  });
  it("reports active GPS as GPS and still permits user to choose a different city", () => {
    expect(deriveMapBrowseLocation({ label: "Device location", source: "gps" }, null))
      .toEqual({ shownBrowsePlace: "Device location", browsingByGps: true });
    expect(route).toContain('data-testid="map-device-gps-active"');
    expect(route).toContain('{mode === "discover" && (');
    expect(route).toContain('showCitySearch && (');
    expect(route).not.toContain('showCitySearch && origin.source !== "gps"');
  });
  it("manual Singapore overrides the browse label even if GPS or region is the underlying origin", () => {
    for (const source of ["gps", "region"] as const) {
      expect(deriveMapBrowseLocation({ label: "Kuala Lumpur", source }, { label: "Singapore" }))
        .toEqual({ shownBrowsePlace: "Singapore", browsingByGps: false });
    }
    expect(route).toContain('shownBrowsePlace} · Use GPS');
    expect(route).toContain('Browsing around ${shownBrowsePlace}. Use device location instead');
  });
  it("does not fabricate/overwrite device geolocation when choosing a city", () => {
    expect(route).toContain("setManualPlace({ lat, lng, label })");
    expect(route).not.toContain("setGeoCoords({ lat, lng })");
    expect(route).toContain('onClick={() => { setManualPlace(null); setDiscoveryMode("device"); geo.request(); }}');
  });
  it("manual-city chooser and GPS status are available to mobile Discover, not Hosting", () => {
    expect(route).toContain('mode === "discover" && (');
    expect(route).toContain('{showCitySearch ? "Close city" : "Choose city"}');
    expect(route).toContain('mode === "hosting"');
    expect(route).toContain('gpsUnavailable={geoBlocked}');
  });
  it("does not claim GPS is off when GPS is actually active", () => {
    expect(route).toContain('gpsUnavailable ? "Location is off" : "Choose a city"');
    expect(route).toContain('Browse another city without changing your device location.');
  });
  it("does not show cached GPS refresh while browsing a manually selected city", () => {
    expect(route).toContain('usingCachedLocation = browsingByGps && geo.fromCache');
  });
});
