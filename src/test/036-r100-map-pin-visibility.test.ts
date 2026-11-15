import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildMapFitCoordinates, mapFitPadding } from "@/lib/map/map-viewport-fit";

const route = readFileSync("src/routes/sessions.map.tsx", "utf8");
const center = { lat: 3.139, lng: 101.6869 };
const first = { lat: 3.21, lng: 101.79 };
const second = { lat: 3.23, lng: 101.75 };

describe("Spec036 R100 G5 — real map pins visible above mobile sheet", () => {
  it("includes GPS/selected region *browsing origin* and all fetched discovery sessions", () => {
    const fit = buildMapFitCoordinates("discover", center, [first, second], null);
    expect(fit).toEqual([[3.139, 101.6869], [3.21, 101.79], [3.23, 101.75]]);
  });
  it("global Hosting frames only owned session venue coords; not GPS nor selected region", () => {
    const fit = buildMapFitCoordinates("hosting", center, [first], null);
    expect(fit).toEqual([[3.21, 101.79]]);
  });
  it("does not shift map for no markers or an explicitly focused selected pin", () => {
    expect(buildMapFitCoordinates("discover", center, [], null)).toEqual([]);
    expect(buildMapFitCoordinates("hosting", center, [], null)).toEqual([]);
    expect(buildMapFitCoordinates("discover", center, [first], "session-123")).toEqual([]);
  });
  it("guards malformed coordinates before Leaflet bounds, preserving honest GPS", () => {
    const fit = buildMapFitCoordinates("discover", center, [
      { lat: Number.NaN, lng: 10 }, { lat: 999, lng: 1 },
      { lat: 1, lng: Number.POSITIVE_INFINITY }, { lat: 0, lng: 0 },
    ], null);
    expect(fit).toEqual([[3.139, 101.6869], [0, 0]]);
  });
  it.each([[320,878],[375,878],[535,878],[768,878],[320,500]])(
    "reserves space for search overlays and mid-height sheet on %ipx x %ipx",
    (width,height) => {
      const p = mapFitPadding(width,height);
      const side = p.paddingTopLeft[0];
      expect(side).toBeGreaterThanOrEqual(16);
      expect(side*2).toBeLessThan(width-100);
      expect(p.paddingTopLeft[1]).toBeGreaterThanOrEqual(110);
      expect(p.paddingBottomRight[1]).toBeGreaterThan(height*0.45);
      expect(p.paddingTopLeft[1]+p.paddingBottomRight[1]).toBeLessThan(height-70);
    },
  );
  it("route uses padded Leaflet fitBounds in both modes after actual marker data arrives", () => {
    expect(route).toContain("fitScope={mode}");
    expect(route).toContain("buildMapFitCoordinates(fitScope, center, markers, selectedId)");
    expect(route).toContain("mapRef.current.fitBounds(L.latLngBounds(fitPoints)");
    expect(route).toContain("...mapFitPadding(mapSize.x, mapSize.y)");
    expect(route).not.toContain('fitToMarkers={mode === "hosting" && !selected}');
  });
  it("remains nonanimated, keeps selected focus, and does not fabricate session pins", () => {
    expect(route).toContain("maxZoom: 14");
    expect(route).toContain("animate: false");
    expect(route).toContain("if (fitPoints.length > 0)");
    expect(route).toContain("markers.forEach((m) =>");
    expect(route).toContain("deriveMapMarkers(sessions)");
  });
});
