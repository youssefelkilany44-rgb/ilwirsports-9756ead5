/**
 * Spec 026 T026 — adoption pin.
 *
 * The route layer is pure and tested on its own in `026-route-layer.test.ts`.
 * This file pins the one thing that cannot be seen from there: that the venue map
 * actually asks the server for a route and draws what it gets, instead of keeping
 * its own hard-coded two-point line.
 *
 * This is a source pin, not a behaviour test — mounting Leaflet in happy-dom would
 * prove less than reading the call it makes.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(
  resolve(process.cwd(), "src/components/sessions/VenueLiveMapCard.tsx"),
  "utf8",
);

describe("026 T026 the venue map draws the real route", () => {
  it("imports the directions server function and the route layer", () => {
    expect(SOURCE).toContain('from "@/lib/map-directions.functions"');
    expect(SOURCE).toContain('from "@/lib/map/route-layer"');
    expect(SOURCE).toContain("routePolyline(");
  });

  it("draws the chosen coordinates instead of a hard-coded two-point line", () => {
    expect(SOURCE).toContain("L.polyline(routeChoice.coords");
    // The old literal straight line must be gone.
    expect(SOURCE).not.toMatch(/L\.polyline\(\s*\[\s*\[userLat, userLng\]/);
  });

  it("shows a drive time only for a real route, and keeps the straight-line label otherwise", () => {
    expect(SOURCE).toContain("routeChoice.isRealRoute");
    expect(SOURCE).toContain("straight-line");
    expect(SOURCE).toContain("drive");
  });

  it("no longer claims that no routing provider is wired", () => {
    expect(SOURCE).not.toContain("no routing provider is wired");
    expect(SOURCE).not.toContain("ETA intentionally removed");
  });
});
