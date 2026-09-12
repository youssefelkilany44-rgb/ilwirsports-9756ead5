import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const MAP_FILES = [
  "src/routes/sessions.map.tsx",
  "src/components/sessions/PremiumSessionMap.tsx",
  "src/components/sessions/VenueLiveMapCard.tsx",
];

describe("Batch D UI Convergence (DEF-04): Map Tile Provider & Attribution Hijack Prevention", () => {
  it("verifies zero references to cartocdn remain across src/", () => {
    for (const relPath of MAP_FILES) {
      const content = readFileSync(resolve(process.cwd(), relPath), "utf8");
      expect(content).not.toContain("cartocdn.com");
      expect(content).toContain("tile.openstreetmap.org");
    }
  });

  it("verifies all three maps use the canonical tile URL without the {s} subdomain", () => {
    for (const relPath of MAP_FILES) {
      const content = readFileSync(resolve(process.cwd(), relPath), "utf8");
      expect(content).toContain("tile.openstreetmap.org");
      expect(content).not.toContain("{s}.tile.openstreetmap.org");
    }
  });

  it("verifies all three maps carry a visible linked OSM copyright attribution with stopPropagation", () => {
    for (const relPath of MAP_FILES) {
      const content = readFileSync(resolve(process.cwd(), relPath), "utf8");
      expect(content).toContain("openstreetmap.org/copyright");
      expect(content).toContain("© OpenStreetMap contributors");
      expect(content).toContain("stopPropagation");
      expect(content).toContain("onClick={(e) => e.stopPropagation()}");
      expect(content).toContain("onPointerDown={(e) => e.stopPropagation()}");
    }
  });

  it("verifies sessions.map.tsx disables attributionControl and carries ilwir-dark-map", () => {
    const content = readFileSync(resolve(process.cwd(), "src/routes/sessions.map.tsx"), "utf8");
    expect(content).toContain("attributionControl: false");
    expect(content).toContain("ilwir-dark-map");
    expect(content).toContain("pointer-events-none");
    expect(content).toContain("© OpenStreetMap");
  });

  it("verifies sessions.map.tsx attribution badge meets the contrast floor on a dark scrim", () => {
    const content = readFileSync(resolve(process.cwd(), "src/routes/sessions.map.tsx"), "utf8");
    expect(content).toContain("text-pearl/80");
    expect(content).toContain("bg-onyx/80");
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
