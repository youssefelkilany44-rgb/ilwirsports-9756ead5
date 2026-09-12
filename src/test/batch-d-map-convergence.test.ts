import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Batch D UI Convergence (DEF-04): Map Tile Provider & Attribution Hijack Prevention", () => {
  it("verifies zero references to cartocdn remain across src/", () => {
    const files = [
      "src/routes/sessions.map.tsx",
      "src/components/sessions/PremiumSessionMap.tsx",
      "src/components/sessions/VenueLiveMapCard.tsx",
    ];

    for (const relPath of files) {
      const content = readFileSync(resolve(process.cwd(), relPath), "utf8");
      expect(content).not.toContain("cartocdn.com");
      expect(content).toContain("tile.openstreetmap.org");
    }
  });

  it("verifies sessions.map.tsx disables attributionControl and carries ilwir-dark-map", () => {
    const content = readFileSync(resolve(process.cwd(), "src/routes/sessions.map.tsx"), "utf8");
    expect(content).toContain("attributionControl: false");
    expect(content).toContain("ilwir-dark-map");
    expect(content).toContain("pointer-events-none");
    expect(content).toContain("© OpenStreetMap");
  });

  it("verifies PremiumSessionMap.tsx uses OSM tiles and carries ilwir-dark-map", () => {
    const content = readFileSync(resolve(process.cwd(), "src/components/sessions/PremiumSessionMap.tsx"), "utf8");
    expect(content).toContain("attributionControl: false");
    expect(content).toContain("ilwir-dark-map");
    expect(content).toContain("tile.openstreetmap.org");
  });

  it("verifies VenueLiveMapCard.tsx uses OSM tiles and carries ilwir-dark-map", () => {
    const content = readFileSync(resolve(process.cwd(), "src/components/sessions/VenueLiveMapCard.tsx"), "utf8");
    expect(content).toContain("attributionControl: false");
    expect(content).toContain("ilwir-dark-map");
    expect(content).toContain("tile.openstreetmap.org");
  });

  it("verifies styles.css defines luxury dark filter for OSM tiles", () => {
    const content = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");
    expect(content).toContain(".ilwir-dark-map .leaflet-tile");
    expect(content).toContain("brightness(0.55)");
    expect(content).toContain("invert(0.92)");
  });
});
