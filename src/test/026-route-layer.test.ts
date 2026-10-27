/**
 * Spec 026 T026 — the route line, its ETA chip and the external navigation links.
 *
 * Reduced motion is a first-class state: the draw-on transition is only added
 * when motion is allowed, and the line is otherwise simply drawn. The external
 * links are built from real venue coordinates or not at all.
 */
import { describe, expect, it } from "vitest";
import {
  externalRouteLinks,
  formatDistance,
  formatEta,
  routeLineStyle,
  routePolyline,
} from "@/lib/map/route-layer";

describe("026 T026 route line", () => {
  it("draws a static line when the reader asked for reduced motion", () => {
    const style = routeLineStyle(true);
    expect(style.className).toBe("ilwir-route-line");
    expect(style.className).not.toContain("--draw");
    expect(style.dashArray).toBeNull();
    expect(style.weight).toBe(5);
  });

  it("adds the draw-on animation and a dash pattern only when motion is allowed", () => {
    const style = routeLineStyle(false);
    expect(style.className).toContain("ilwir-route-line--draw");
    expect(style.dashArray).toBe("12 10");
    // Same geometry, same colour: only the presentation differs.
    expect(style.color).toBe(routeLineStyle(true).color);
  });
});

describe("026 T026 ETA and distance copy", () => {
  it("never shows less than a minute and rolls over to hours", () => {
    expect(formatEta(20)).toBe("1 min");
    expect(formatEta(60)).toBe("1 min");
    expect(formatEta(720)).toBe("12 min");
    expect(formatEta(3540)).toBe("59 min");
    expect(formatEta(3600)).toBe("1 h");
    expect(formatEta(5400)).toBe("1 h 30");
  });

  it("returns null instead of inventing an ETA from a bad number", () => {
    expect(formatEta(0)).toBeNull();
    expect(formatEta(-5)).toBeNull();
    expect(formatEta(Number.NaN)).toBeNull();
  });

  it("formats metres below a kilometre and one decimal above", () => {
    expect(formatDistance(420)).toBe("420 m");
    expect(formatDistance(999)).toBe("999 m");
    expect(formatDistance(1000)).toBe("1.0 km");
    expect(formatDistance(5230)).toBe("5.2 km");
    expect(formatDistance(0)).toBeNull();
  });
});

describe("026 T026 external navigation links", () => {
  it("opens Google Maps and Waze at the real venue coordinates", () => {
    const links = externalRouteLinks({ lat: 3.139, lng: 101.6869 });
    expect(links).not.toBeNull();
    expect(links!.google).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=3.139%2C101.6869&travelmode=driving",
    );
    expect(links!.waze).toBe("https://waze.com/ul?ll=3.139%2C101.6869&navigate=yes&zoom=17");
  });

  it("carries the walking profile through to Google Maps", () => {
    const links = externalRouteLinks({ lat: 3.139, lng: 101.6869 }, "walking");
    expect(links!.google).toContain("travelmode=walking");
  });

  it("returns null rather than linking a search for a venue we do not have", () => {
    expect(externalRouteLinks({ lat: null, lng: 101.6869 })).toBeNull();
    expect(externalRouteLinks({ lat: 3.139, lng: undefined })).toBeNull();
    expect(externalRouteLinks({ lat: 91, lng: 101.6869 })).toBeNull();
    expect(externalRouteLinks({ lat: 3.139, lng: 181 })).toBeNull();
  });
});

describe("026 T026 polyline choice", () => {
  const from: [number, number] = [3.1, 101.6];
  const to: [number, number] = [3.2, 101.7];
  const realRoute = {
    ok: true as const,
    coords: [
      [3.1, 101.6],
      [3.15, 101.65],
      [3.2, 101.7],
    ] as Array<[number, number]>,
    durationS: 600,
    distanceM: 4000,
  };

  it("draws the real road when the server returned one", () => {
    const line = routePolyline(realRoute, { from, to }, false);
    expect(line.isRealRoute).toBe(true);
    expect(line.coords).toEqual(realRoute.coords);
    expect(line.style.className).toContain("--draw");
    expect(line.eta).toBe("10 min");
    expect(line.distance).toBe("4.0 km");
  });

  it("keeps the dashed straight line — labelled as straight — when there is no route", () => {
    const line = routePolyline(null, { from, to }, false);
    expect(line.isRealRoute).toBe(false);
    expect(line.coords).toEqual([from, to]);
    expect(line.style.dashArray).toBe("6 8");
    expect(line.eta).toBeNull();
    expect(line.distance).toBeNull();
  });

  it("treats a failed directions call exactly like no route", () => {
    const line = routePolyline({ ok: false, code: "upstream" }, { from, to }, true);
    expect(line.isRealRoute).toBe(false);
    expect(line.style.dashArray).toBe("6 8");
  });

  it("ignores a route with fewer than two points", () => {
    const line = routePolyline(
      { ok: true, coords: [[3.1, 101.6]], durationS: 60, distanceM: 100 },
      { from, to },
      false,
    );
    expect(line.isRealRoute).toBe(false);
    expect(line.coords).toEqual([from, to]);
  });
});
