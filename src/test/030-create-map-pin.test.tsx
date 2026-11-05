// @vitest-environment happy-dom
/**
 * 030 T040 — professional creation map.
 *
 * Source-contract plus one pure validation assertion: mounting the whole
 * five-step wizard would test the harness. The contract that matters is that
 * geolocation can set coordinates, the map is deferred, the pin still owns the
 * lat/lng gate, and the truthful validation copy is unchanged.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateSessionVenueDetailed } from "@/components/sessions/SessionVenueField";

const FIELD = "src/components/sessions/SessionVenueField.tsx";
const WIZARD = "src/routes/sessions.new.tsx";

describe("030 T040 — creation venue map", () => {
  it("offers a 44px Use my location control with honest denial states", () => {
    const src = readFileSync(FIELD, "utf8");
    expect(src).toContain("navigator.geolocation.getCurrentPosition");
    expect(src).toContain("Use my location");
    expect(src).toContain("Location permission was denied");
    expect(src).toContain("cannot share a location");
    expect(src).toContain("min-h-11");
    // Coordinates flow through the existing controlled onChange, never a
    // second source of truth.
    expect(src).toContain("onChange({");
    expect(src).toContain("lat: la,");
    expect(src).toContain("lng: ln,");
  });

  it("defers the Leaflet preview so the wizard's first paint is fast", () => {
    const src = readFileSync(FIELD, "utf8");
    expect(src).toContain("DeferredMapMount");
    const start = src.indexOf("<DeferredMapMount");
    const map = src.indexOf("<VenueLiveMapCard", start);
    const close = src.indexOf("</DeferredMapMount>", start);
    expect(start).toBeGreaterThan(-1);
    expect(map).toBeGreaterThan(start);
    expect(close).toBeGreaterThan(map);
  });

  it("keeps the Basics step gated on real coordinates", () => {
    const src = readFileSync(WIZARD, "utf8");
    expect(src).toContain("Title, sport, start time and venue are required");
    expect(src).toContain("!!form.lat && !!form.lng");
  });

  it("keeps the truthful coordinate validation copy", () => {
    const blocked = validateSessionVenueDetailed({
      venue_id: null,
      venue_name: "Somewhere",
      venue_address: "1 Jalan Test",
      venue_city: "Kuala Lumpur",
      lat: null,
      lng: null,
      venue_type: "outdoor",
    });
    expect(blocked.valid).toBe(false);
    expect(blocked.issues).toContain("coords");
    expect(blocked.message).toBe("Drop a pin or pick a nearby venue so we can show the map.");

    const ready = validateSessionVenueDetailed({
      venue_id: null,
      venue_name: "Somewhere",
      venue_address: "1 Jalan Test",
      venue_city: "Kuala Lumpur",
      lat: 3.139,
      lng: 101.6869,
      venue_type: "outdoor",
    });
    expect(ready.valid).toBe(true);
  });
});
