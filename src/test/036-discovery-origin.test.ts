import { describe, expect, it } from "vitest";
import { buildRegion } from "@/lib/location";
import { resolveDiscoveryOrigin } from "@/lib/discovery-origin";

const malaysia = buildRegion("MY", "user", "Kuala Lumpur");
const jakarta = { lat: -6.2088, lng: 106.8456, area: "Special Capital Region of Jakarta" };

function resolve(overrides: Partial<Parameters<typeof resolveDiscoveryOrigin>[0]> = {}) {
  return resolveDiscoveryOrigin({
    region: malaysia,
    manualOverride: false,
    mode: "follow",
    lat: jakarta.lat,
    lng: jakarta.lng,
    area: jakarta.area,
    status: "granted",
    fromCache: false,
    confidence: "precise",
    ...overrides,
  });
}

describe("Spec036 R91 discovery origin", () => {
  it("uses fresh, permitted device GPS automatically when the player has not selected a region", () => {
    expect(resolve().source).toBe("gps");
    expect(resolve().label).toBe("Special Capital Region of Jakarta");
  });

  it("manual Malaysia selection overrides stale Jakarta geolocation across Home, Sessions and Map", () => {
    const origin = resolve({ manualOverride: true });
    expect(origin.source).toBe("region");
    expect(origin.label).toBe("Kuala Lumpur");
    expect(origin.lat).toBeCloseTo(3.139, 3);
    expect(origin.lng).toBeCloseTo(101.6869, 3);
    expect(origin.approximate).toBe(true);
  });

  it("explicit Use GPS takes precedence over an older saved MY region", () => {
    const origin = resolve({ manualOverride: true, mode: "device" });
    expect(origin.source).toBe("gps");
    expect(origin.lat).toBe(jakarta.lat);
  });

  it("does not treat cached Jakarta coordinates as current GPS", () => {
    const origin = resolve({ fromCache: true, confidence: "cached", manualOverride: false });
    expect(origin.source).toBe("region");
    expect(origin.label).toBe("Kuala Lumpur");
  });

  it("permission denial falls back to the selected region, never to denied device coordinates", () => {
    const origin = resolve({ status: "denied", manualOverride: false });
    expect(origin.source).toBe("region");
    expect(origin.lng).toBeCloseTo(101.6869, 3);
  });

  it("does not resolve an incorrectly saved foreign city for a Malaysian country", () => {
    const origin = resolve({ region: buildRegion("MY", "user", "Jakarta"), manualOverride: true });
    expect(origin.source).toBe("region");
    expect(origin.lat).toBeCloseTo(3.139, 3);
    expect(origin.label).toBe("Kuala Lumpur");
  });

  it("unknown country coordinates do not pretend to be accurate GPS", () => {
    const origin = resolve({ region: buildRegion("ZZ", "user"), mode: "region" });
    expect(origin).toMatchObject({ source: "unknown", lat: null, lng: null });
  });

  it("region selection can choose Indonesia deliberately", () => {
    const origin = resolve({ region: buildRegion("ID", "user", "Jakarta"), manualOverride: true });
    expect(origin.source).toBe("region");
    expect(origin.label).toBe("Jakarta");
    expect(origin.lat).toBeCloseTo(-6.2088, 3);
  });
});
