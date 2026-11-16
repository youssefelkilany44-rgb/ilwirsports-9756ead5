import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const home = readFileSync("src/routes/_tabs.index.tsx", "utf8");
const translations = readFileSync("src/lib/i18n.tsx", "utf8");

describe("Spec036 G5 A116 distinct home discovery actions", () => {
  it("keeps two real, distinct destinations with different icons", () => {
    expect(home).toMatch(/to="\/sessions\/map"[\s\S]{0,680}t\("home\.discoveryMap"\)/);
    expect(home).toMatch(/to="\/discover"[\s\S]{0,780}t\("home\.discover\.label"\)/);
    expect(home).toContain('<Radar className="h-3.5 w-3.5 text-onyx" />');
    expect(home).toContain('<Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />');
  });
  it("gives the map and the broader directory unique purpose-led names in every locale", () => {
    const mapLabels = [...translations.matchAll(/"home\.discoveryMap":\s*"([^"]+)"/g)].map(m => m[1]);
    const browseLabels = [...translations.matchAll(/"home\.discover\.label":\s*"([^"]+)"/g)].map(m => m[1]);
    expect(mapLabels).toHaveLength(7);
    expect(browseLabels).toHaveLength(7);
    expect(mapLabels[0]).toBe("Explore Session Map");
    expect(browseLabels[0]).toBe("Browse Sports & Clubs");
    mapLabels.forEach((label, i) => {
      expect(label).not.toBe(browseLabels[i]);
      expect(label.length).toBeGreaterThan(8);
      expect(browseLabels[i].length).toBeGreaterThan(8);
    });
  });
});
