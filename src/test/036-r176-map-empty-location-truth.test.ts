import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const map = readFileSync("src/routes/sessions.map.tsx", "utf8");

describe("Spec036 G5 R176 map empty-state location truth", () => {
  it("names the actual selected browse area instead of claiming the visitor lives there", () => {
    expect(map).not.toContain("Your city is quiet right now.");
    expect(map).not.toContain("New sessions usually appear in the evening.");
    expect(map).toContain("No sessions found while browsing {browsePlace}.");
    expect(map).toContain("not necessarily your device location");
  });
  it("opens voluntary city selection from the empty state and exposes the map controls", () => {
    expect(map).toContain('browsePlace={shownBrowsePlace}');
    expect(map).toContain('onChooseCity={() => { setShowCitySearch(true); setSheetSnap("peek"); }}');
    expect(map).toContain('onClick={onChooseCity}');
    expect(map).toContain("Choose another city");
  });
  it("allows denied-GPS browsing without requiring geolocation", () => {
    expect(map).toContain("Choose a city to browse sessions without granting GPS permission.");
    expect(map).toContain("Choose city");
    expect(map).toContain('data-testid="map-discovery-origin"');
    expect(map).toContain('setDiscoveryMode("device"); geo.request();');
  });
  it("keeps host-only map empty state and normal session routes distinct", () => {
    expect(map).toContain('data-testid="host-map-empty"');
    expect(map).toContain('to="/sessions/new"');
    expect(map).toContain('aria-label="Session discovery map"');
  });
});
