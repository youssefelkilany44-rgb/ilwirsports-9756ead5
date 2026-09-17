import { describe, it, expect } from "vitest";
import { resolveJakimZone, resolveJakimZoneDetailed } from "@/lib/prayer-reference";

/**
 * Worship-truth guard: the coarse national bbox for Malaysia swallows two
 * neighbouring countries (Pontianak ID, Brunei BN). Before the distance gate
 * those cities resolved to real Malaysian e-Solat zones and were labelled
 * "official JAKIM" — a worship-truth violation. A Malaysian venue near a
 * border must still resolve; a foreign one must fall through to a calculated
 * method.
 */
describe("jakim zone distance gate (foreign cities)", () => {
  it("rejects Pontianak, Indonesia despite the bbox", () => {
    // 0.03, 109.32 — inside the Borneo box, ~200km from SWK07
    expect(resolveJakimZone(0.03, 109.32)).toBeNull();
    const d = resolveJakimZoneDetailed(0.03, 109.32);
    expect(d.zone).toBeNull();
    expect(d.state).toBeNull();
  });

  it("rejects Brunei despite the bbox", () => {
    // 4.89, 114.74 — ~40km from SWK01 (Limbang)
    expect(resolveJakimZone(4.89, 114.74)).toBeNull();
  });

  it("still resolves real Malaysian cities (regression guard)", () => {
    expect(resolveJakimZone(3.139, 101.6869)?.code).toBe("WLY01"); // KL
    expect(resolveJakimZone(1.5533, 110.3592)?.code).toBe("SWK08"); // Kuching
  });

  it("still resolves a border-area Malaysian point guarded by distance", () => {
    // A point inside Malaysia close to a gazetted centroid keeps its zone.
    const d = resolveJakimZoneDetailed(3.139, 101.6869);
    expect(d.zone).not.toBeNull();
    expect(d.distanceKm).toBeLessThanOrEqual(25);
  });
});
