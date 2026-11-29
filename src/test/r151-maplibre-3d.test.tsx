// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MAPLIBRE_DEFAULT_PITCH_3D,
  MAPLIBRE_STYLE_DAY,
  MAPLIBRE_STYLE_NIGHT,
  resolveMapLibreStyle,
} from "@/components/map/MapLibreDiscoveryMap";
import { buildSessionPinHtml } from "@/lib/map/pins";

const ROOT = resolve(process.cwd());

describe("R151 — MapLibre GL 3D Vector Discovery Map", () => {
  it("declares maplibre-gl in package.json dependencies", () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
    expect(pkg.dependencies["maplibre-gl"]).toBeTruthy();
  });

  it("maps Day mode to OpenFreeMap liberty and Night/Barakah mode to OpenFreeMap dark", () => {
    expect(MAPLIBRE_STYLE_DAY).toBe("https://tiles.openfreemap.org/styles/liberty");
    expect(MAPLIBRE_STYLE_NIGHT).toBe("https://tiles.openfreemap.org/styles/dark");
    expect(resolveMapLibreStyle("light")).toBe(MAPLIBRE_STYLE_DAY);
    expect(resolveMapLibreStyle("dark")).toBe(MAPLIBRE_STYLE_NIGHT);
    expect(MAPLIBRE_DEFAULT_PITCH_3D).toBeGreaterThanOrEqual(45);
  });

  it("renders expressive ILWIR pin HTML with hosted crown and sport glyphs", () => {
    const html = buildSessionPinHtml({
      title: "Midnight Futsal KL",
      sportSlug: "futsal",
      tone: "open",
      selected: true,
      isHosted: true,
    });
    expect(html).toContain("ilwir-map-pin--selected");
    expect(html).toContain("ilwir-map-pin--hosted");
    expect(html).toContain("HOST");
    expect(html).toContain("Midnight Futsal KL");
  });

  it("wires MapLibreDiscoveryMap with 3D/2D toggle and WebGL fallback to DarkLeafletMap", () => {
    const mapRouteSrc = readFileSync(resolve(ROOT, "src/routes/sessions.map.tsx"), "utf8");
    const mapLibreSrc = readFileSync(
      resolve(ROOT, "src/components/map/MapLibreDiscoveryMap.tsx"),
      "utf8",
    );

    expect(mapRouteSrc).toContain("MapLibreDiscoveryMap");
    expect(mapRouteSrc).toContain("data-testid=\"map-3d-toggle\"");
    expect(mapRouteSrc).toContain("onFallbackToLeaflet={() => setUseLeafletFallback(true)}");
    expect(mapRouteSrc).toContain("useLeafletFallback ?");
    expect(mapLibreSrc).toContain("hasWebGLSupport");
    expect(mapLibreSrc).toContain("map.flyTo");
    expect(mapLibreSrc).toContain("map.easeTo");
    expect(mapLibreSrc).toContain("map.setStyle");
    expect(mapLibreSrc).toContain("NavigationControl");
  });
});
