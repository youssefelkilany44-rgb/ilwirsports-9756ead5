import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const map = readFileSync(join(root, "src/routes/sessions.map.tsx"), "utf8");
const sessions = readFileSync(join(root, "src/routes/_tabs.sessions.tsx"), "utf8");
const home = readFileSync(join(root, "src/components/LiveNearYou.tsx"), "utf8");
const region = readFileSync(join(root, "src/components/location/RegionPicker.tsx"), "utf8");

describe("Spec036 A121-A124 shared location contract", () => {
  it("Home and Sessions resolve discovery with the same origin hook", () => {
    expect(home).toContain("useDiscoveryOrigin()");
    expect(sessions).toContain("useDiscoveryOrigin()");
    expect(sessions).toContain("lat: origin.lat");
    expect(sessions).toContain("ignore_radius: effectiveIgnoreRadius");
  });

  it("region picker changes discovery and offers GPS restoration with explanation", () => {
    expect(region).toContain('setDiscoveryMode("region")');
    expect(region).toContain('setDiscoveryMode("device")');
    expect(region).toContain("Use my current location");
    expect(region).not.toContain("Live nearby map uses GPS separately.");
  });

  it("typed map city is not persisted as device GPS and controls map session query", () => {
    expect(map).toContain("setManualPlace({ lat, lng, label })");
    expect(map).not.toContain("geo.set(lat, lng)");
    expect(map).toContain("lat: mapLat");
    expect(map).toContain("lng: mapLng");
    expect(map).toContain("setManualPlace(null)");
  });
});
