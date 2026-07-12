/**
 * Cache-invalidation stress tests for the canonical prayer query key.
 *
 * The Deen tab, PremiumSessionMap, Arena and home widgets all key their
 * React-Query cache with `buildCanonicalPrayerCacheKey`. If that helper
 * ever returns an equal key for two logically-different lookups, users
 * would see stale official/calculated timings across venue moves,
 * cross-border trips, or local-midnight rollovers. These tests pin the
 * invariants.
 */
import { describe, it, expect } from "vitest";
import { buildCanonicalPrayerCacheKey, resolvePrayerAuthorityPlan } from "@/lib/prayer-canonical";
import { describeDiyanetAuthority, resolveDiyanetDistrict } from "@/lib/prayer-reference";

const at = (iso: string) => new Date(iso).toISOString();

describe("buildCanonicalPrayerCacheKey — venue changes", () => {
  it("different venues (>110m apart) produce different keys", () => {
    const a = buildCanonicalPrayerCacheKey({
      lat: 3.139,
      lng: 101.6869,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    const b = buildCanonicalPrayerCacheKey({
      lat: 3.15,
      lng: 101.7,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    expect(a).not.toEqual(b);
  });

  it("micro-jitter within ~55m collapses to the same key", () => {
    // 3rd-decimal rounding ⇒ ±~55m tolerance, so GPS jitter doesn't thrash.
    const a = buildCanonicalPrayerCacheKey({
      lat: 3.1391,
      lng: 101.68691,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    const b = buildCanonicalPrayerCacheKey({
      lat: 3.1389,
      lng: 101.68694,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    expect(a).toEqual(b);
  });

  it("cross-border move (KL → SG) invalidates via timezone segment", () => {
    const kl = buildCanonicalPrayerCacheKey({
      lat: 3.139,
      lng: 101.6869,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    const sg = buildCanonicalPrayerCacheKey({
      lat: 1.3521,
      lng: 103.8198,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Singapore",
    });
    expect(kl).not.toEqual(sg);
    // Even if timezone strings happened to coincide, coords still differ.
    expect(kl.slice(1)).not.toEqual(sg.slice(1));
  });
});

describe("buildCanonicalPrayerCacheKey — timezone shifts", () => {
  it("same coords, different declared timezone → distinct keys", () => {
    // Border venues where the effective authority region could change.
    const utc = buildCanonicalPrayerCacheKey({
      lat: 41.0082,
      lng: 28.9784,
      at: at("2026-07-04T21:30:00Z"),
      timezone: "UTC",
    });
    const tr = buildCanonicalPrayerCacheKey({
      lat: 41.0082,
      lng: 28.9784,
      at: at("2026-07-04T21:30:00Z"),
      timezone: "Europe/Istanbul",
    });
    expect(utc).not.toEqual(tr);
  });

  it("invalid timezone falls back to ISO date without throwing", () => {
    expect(() =>
      buildCanonicalPrayerCacheKey({
        lat: 0,
        lng: 0,
        at: at("2026-07-04T00:00:00Z"),
        timezone: "Not/A_Real_Zone",
      }),
    ).not.toThrow();
  });
});

describe("buildCanonicalPrayerCacheKey — local midnight boundary", () => {
  it("KL: 23:59 vs 00:01 local produce different date segments", () => {
    // Asia/Kuala_Lumpur = UTC+8. 2026-07-04 15:59Z = 23:59 MYT.
    const before = buildCanonicalPrayerCacheKey({
      lat: 3.139,
      lng: 101.6869,
      at: at("2026-07-04T15:59:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    const after = buildCanonicalPrayerCacheKey({
      lat: 3.139,
      lng: 101.6869,
      at: at("2026-07-04T16:01:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    });
    expect(before).not.toEqual(after);
    expect(before[before.length - 1]).toBe("2026-07-04");
    expect(after[after.length - 1]).toBe("2026-07-05");
  });

  it("Istanbul: cross-midnight session gets a fresh key even when UTC day is unchanged", () => {
    // Europe/Istanbul = UTC+3. 2026-07-04 20:59Z = 23:59 TRT; 2026-07-04 21:01Z = 00:01 next day TRT.
    const before = buildCanonicalPrayerCacheKey({
      lat: 41.0082,
      lng: 28.9784,
      at: at("2026-07-04T20:59:00Z"),
      timezone: "Europe/Istanbul",
    });
    const after = buildCanonicalPrayerCacheKey({
      lat: 41.0082,
      lng: 28.9784,
      at: at("2026-07-04T21:01:00Z"),
      timezone: "Europe/Istanbul",
    });
    expect(before[before.length - 1]).toBe("2026-07-04");
    expect(after[after.length - 1]).toBe("2026-07-05");
    expect(before).not.toEqual(after);
  });

  it("Same absolute instant, different tz → different local date segments", () => {
    // 2026-07-04 18:00Z: Auckland is already 2026-07-05, Honolulu still 2026-07-04.
    const nz = buildCanonicalPrayerCacheKey({
      lat: -36.85,
      lng: 174.76,
      at: at("2026-07-04T18:00:00Z"),
      timezone: "Pacific/Auckland",
    });
    const hi = buildCanonicalPrayerCacheKey({
      lat: 21.31,
      lng: -157.86,
      at: at("2026-07-04T18:00:00Z"),
      timezone: "Pacific/Honolulu",
    });
    expect(nz[nz.length - 1]).toBe("2026-07-05");
    expect(hi[hi.length - 1]).toBe("2026-07-04");
  });
});

describe("buildCanonicalPrayerCacheKey — determinism", () => {
  it("identical inputs → structurally identical keys (stable across calls)", () => {
    const args = {
      lat: 3.139,
      lng: 101.6869,
      at: at("2026-07-04T05:00:00Z"),
      timezone: "Asia/Kuala_Lumpur",
    };
    expect(buildCanonicalPrayerCacheKey(args)).toEqual(buildCanonicalPrayerCacheKey(args));
  });

  it("namespaced under 'prayer-canonical' to avoid collision with legacy keys", () => {
    const k = buildCanonicalPrayerCacheKey({
      lat: 0,
      lng: 0,
      at: at("2026-01-01T00:00:00Z"),
      timezone: "UTC",
    });
    expect(k[0]).toBe("prayer-canonical");
  });
});

describe("describeDiyanetAuthority — mirror label behavior", () => {
  it("high-confidence Istanbul district → CALCULATED (never official, ezanvakti is a mirror)", () => {
    const d = resolveDiyanetDistrict(41.0082, 28.9784);
    expect(d?.confidence).toBe("high");
    const a = describeDiyanetAuthority(d!);
    expect(a.kind).toBe("calculated");
    expect(a.method.id).toBe(13);
    expect(a.method.name).toContain("Diyanet method");
    // Guard against regression: no "official" wording anywhere.
    expect(JSON.stringify(a).toLowerCase()).not.toContain("official");
  });

  it("high-confidence Ankara → calculated Diyanet method · Ankara", () => {
    const d = resolveDiyanetDistrict(39.92, 32.85);
    expect(d?.id).toBe("9206");
    const a = describeDiyanetAuthority(d!);
    expect(a.kind).toBe("calculated");
    expect(a.method.name).toContain("Ankara");
  });

  it("low-confidence district → calculated Diyanet method label (never claims official)", () => {
    const low = { id: "9999", name: "SomeVillage", confidence: "low" as const };
    const a = describeDiyanetAuthority(low);
    expect(a.kind).toBe("calculated");
    expect(a.method.id).toBe(13);
    expect(a.method.name.toLowerCase()).not.toContain("official");
  });

  it("plan still routes Turkey coords through the diyanet attempt", () => {
    const plan = resolvePrayerAuthorityPlan(41.0082, 28.9784);
    expect(plan.attempts[0]).toMatchObject({ kind: "diyanet", timezone: "Europe/Istanbul" });
  });
});
