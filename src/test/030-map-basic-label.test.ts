// @vitest-environment node
/**
 * 030 map fallback — when Mapbox tiles fail the card must say so.
 *
 * Runtime proof on 2026-11-06 showed Mapbox active with a 200 tile, but the
 * fallback path still needs an honest label: a user must never be told the
 * premium style is live when CARTO is serving the tiles.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILES = [
  "src/components/sessions/PremiumSessionMap.tsx",
  "src/components/sessions/VenueLiveMapCard.tsx",
];

describe("030 map provider honesty", () => {
  it("labels the CARTO fallback as a basic map", () => {
    for (const file of FILES) {
      const src = readFileSync(file, "utf8");
      expect(src, `${file} must label the fallback`).toContain('data-testid="basic-map-label"');
      expect(src).toContain("Basic map");
      // The label is gated on the active provider, never shown for Mapbox.
      expect(src).toMatch(/tileProvider === "carto-dark"/);
    }
  });

  it("only claims Mapbox attribution when Mapbox is the active provider", () => {
    for (const file of FILES) {
      const src = readFileSync(file, "utf8");
      expect(src).toContain('tileProvider === "mapbox"');
      expect(src).not.toMatch(/© Mapbox[^\n]*© OpenStreetMap contributors/);
    }
  });
});
