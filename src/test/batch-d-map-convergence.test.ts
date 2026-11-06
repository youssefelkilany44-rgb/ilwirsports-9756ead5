import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const MAP_FILES = [
  "src/routes/sessions.map.tsx",
  "src/components/sessions/PremiumSessionMap.tsx",
  "src/components/sessions/VenueLiveMapCard.tsx",
];
const source = (file: string) => readFileSync(resolve(process.cwd(), file), "utf8");

describe("Batch D UI Convergence (DEF-04): truthful shared map tiles and attribution", () => {
  it("all interactive maps use one provider that can switch on tile failures", () => {
    for (const file of MAP_FILES) {
      const code = source(file);
      expect(code).toContain("createBaseLayer");
      expect(code).toContain("ilwir-dark-map");
      expect(code).toContain("attributionControl: false");
      expect(code).not.toContain("L.tileLayer(");
    }
  });

  it("the provider never loads keyless CARTO and uses canonical OSM as best-effort fallback", () => {
    const code = source("src/lib/map/tile-provider.ts");
    expect(code).toContain("https://tile.openstreetmap.org/{z}/{x}/{y}.png");
    expect(code).not.toContain("{s}.tile.openstreetmap.org");
    expect(code).toContain("VITE_CARTO_BASEMAP_PUBLIC_KEY");
    expect(code).toContain('let activeProvider: MapTileProvider = "osm"');
    expect(code).toContain("rastertiles/dark_all/{z}/{x}/{y}.png?key=");
    expect(code).toContain("onTileLoad");
    expect(code).toContain("tileerror");
    expect(code).toContain('setStatus("failed")');
  });

  it("all maps expose a visible linked copyright badge and protect map gestures", () => {
    for (const file of MAP_FILES) {
      const code = source(file);
      expect(code).toContain("openstreetmap.org/copyright");
      expect(code).toContain("© OpenStreetMap contributors");
      expect(code).toContain("stopPropagation");
      expect(code).toContain("onClick={(e) => e.stopPropagation()}");
      expect(code).toContain("onPointerDown={(e) => e.stopPropagation()}");
    }
  });

  it("all map attribution badges remain readable against a dark scrim", () => {
    for (const file of MAP_FILES) {
      const code = source(file);
      expect(code).toContain("text-pearl/80");
      expect(code).toMatch(/bg-onyx\/(?:80|85)/);
    }
  });

  it("venue map waits for painted tile events, never just Leaflet whenReady", () => {
    const code = source("src/components/sessions/VenueLiveMapCard.tsx");
    expect(code).toContain("onStatusChange:");
    expect(code).toContain('status === "ready"');
    expect(code).not.toContain("mapRef.current.whenReady");
    expect(code).toContain("10_000");
    expect(code).toContain("Retry map");
  });

  it("session map exposes a real tile-failure destination card", () => {
    const code = source("src/components/sessions/PremiumSessionMap.tsx");
    expect(code).toContain("onStatusChange: setTileStatus");
    expect(code).toContain('tileStatus === "failed"');
    expect(code).toContain('data-testid="psm-tile-fallback"');
    expect(code).toContain("Open in Google Maps");
    expect(code).toContain('target="_blank"');
    expect(code).toContain('rel="noopener noreferrer"');
  });

  it("the shared style has a light-tile dark filter and does not invert already-dark maps", () => {
    const css = source("src/styles.css");
    expect(css).toContain(".ilwir-dark-map .leaflet-tile");
    expect(css).toContain("filter: saturate(0.96) contrast(1.04)");
    expect(css).not.toContain("invert(0.92)");
    expect(css).toContain(".ilwir-dark-map.ilwir-map-provider-mapbox .leaflet-tile");
    expect(css).toContain(".ilwir-dark-map.ilwir-map-provider-carto-dark .leaflet-tile");
  });

  it("session and venue maps preserve sport-specific markers and a navigation action", () => {
    const session = source("src/components/sessions/PremiumSessionMap.tsx");
    const venue = source("src/components/sessions/VenueLiveMapCard.tsx");
    expect(session).toContain("pulseIconHTML(title, sport)");
    expect(venue).toContain("sportEmoji");
    expect(venue).toContain("Open directions");
    expect(session).toContain("directionsHref");
  });
});
