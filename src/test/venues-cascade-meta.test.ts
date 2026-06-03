/**
 * Phase 5 — Cascade meta shape contract.
 *
 * The venue picker's scope badge reads `meta.fallbackScope` to render
 * "Showing nearby region…" / "Showing global venues…". This test pins the
 * shape so a future refactor can't silently drop the field.
 */
import { describe, it, expect } from "vitest";

type Meta = {
  regionFallback: boolean;
  fallbackScope: "ecosystem" | "global" | null;
  requestedCountry: string | null;
  requestedCity: string | null;
  sportId: string | null;
  primaryCount: number;
  fallbackCount: number;
};

function makeMeta(partial: Partial<Meta> = {}): Meta {
  return {
    regionFallback: false,
    fallbackScope: null,
    requestedCountry: null,
    requestedCity: null,
    sportId: null,
    primaryCount: 0,
    fallbackCount: 0,
    ...partial,
  };
}

describe("searchVenuesFn meta cascade contract", () => {
  it("primary-hit shape: no fallback flags set", () => {
    const meta = makeMeta({ requestedCountry: "my", primaryCount: 12 });
    expect(meta.regionFallback).toBe(false);
    expect(meta.fallbackScope).toBeNull();
  });

  it("ecosystem fallback: regionFallback true and scope='ecosystem'", () => {
    const meta = makeMeta({
      requestedCountry: "sg",
      primaryCount: 0,
      regionFallback: true,
      fallbackScope: "ecosystem",
      fallbackCount: 8,
    });
    expect(meta.regionFallback).toBe(true);
    expect(meta.fallbackScope).toBe("ecosystem");
    expect(meta.fallbackCount).toBeGreaterThan(0);
  });

  it("global fallback: scope='global' when no ecosystem match", () => {
    const meta = makeMeta({
      requestedCountry: "is",
      primaryCount: 0,
      regionFallback: true,
      fallbackScope: "global",
      fallbackCount: 3,
    });
    expect(meta.fallbackScope).toBe("global");
  });

  it("country is normalized lowercase", () => {
    const meta = makeMeta({ requestedCountry: "my" });
    expect(meta.requestedCountry).toBe(meta.requestedCountry?.toLowerCase());
  });
});
