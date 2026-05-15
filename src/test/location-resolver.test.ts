import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  detectFromLocale,
  detectFromTimezone,
  buildRegion,
  resolveRegion,
  clearRegionCache,
  COUNTRY_CURRENCY,
  DEFAULT_REGION,
} from "@/lib/location";

beforeEach(() => {
  clearRegionCache();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("detectFromLocale", () => {
  it("uses BCP-47 region subtag when present", () => {
    expect(detectFromLocale("en-MY")).toBe("MY");
    expect(detectFromLocale("ar-EG")).toBe("EG");
    expect(detectFromLocale("en_GB")).toBe("GB");
  });
  it("falls back to language hint", () => {
    expect(detectFromLocale("ms")).toBe("MY");
    expect(detectFromLocale("id")).toBe("ID");
    expect(detectFromLocale("tr")).toBe("TR");
  });
  it("returns null for unknown / empty", () => {
    expect(detectFromLocale(null)).toBeNull();
    expect(detectFromLocale("")).toBeNull();
    expect(detectFromLocale("xx")).toBeNull();
  });
});

describe("detectFromTimezone", () => {
  it("maps known timezones", () => {
    expect(detectFromTimezone("Asia/Kuala_Lumpur")).toBe("MY");
    expect(detectFromTimezone("Africa/Cairo")).toBe("EG");
    expect(detectFromTimezone("Europe/London")).toBe("GB");
  });
  it("returns null for unknown timezones", () => {
    expect(detectFromTimezone("Mars/Olympus")).toBeNull();
    expect(detectFromTimezone(null)).toBeNull();
  });
});

describe("buildRegion", () => {
  it("attaches currency from country", () => {
    expect(buildRegion("MY", "user").currency).toBe("MYR");
    expect(buildRegion("EG", "ip").currency).toBe("EGP");
    expect(buildRegion("US", "locale").currency).toBe("USD");
  });
  it("assigns confidence per source", () => {
    expect(buildRegion("MY", "user").confidence).toBe("high");
    expect(buildRegion("MY", "gps").confidence).toBe("high");
    expect(buildRegion("MY", "ip").confidence).toBe("medium");
    expect(buildRegion("MY", "saved").confidence).toBe("medium");
    expect(buildRegion("MY", "locale").confidence).toBe("low");
    expect(buildRegion("MY", "timezone").confidence).toBe("low");
  });
  it("upper-cases country and falls back currency to USD", () => {
    const r = buildRegion("zz", "user");
    expect(r.country).toBe("ZZ");
    expect(r.currency).toBe("USD");
  });
});

/**
 * Helpers to deterministically isolate each layer of the priority chain.
 * jsdom returns a real navigator.language and Intl timezone, so we stub them
 * to make each test focus on the boundary it claims to test.
 */
function stubLocale(value: string | undefined) {
  Object.defineProperty(navigator, "language", { value, configurable: true });
}

function stubTimezone(tz: string) {
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
    // @ts-expect-error — partial mock is enough for resolvedOptions().timeZone
    () => ({ resolvedOptions: () => ({ timeZone: tz }) }),
  );
}

describe("resolveRegion priority chain", () => {
  it("1. user preference wins over locale, timezone, and IP", () => {
    stubLocale("en-US");
    stubTimezone("America/New_York");
    const r = resolveRegion({
      userPreferredCountry: "EG",
      userPreferredCity: "Cairo",
      ipCountry: "MY",
    });
    expect(r.country).toBe("EG");
    expect(r.source).toBe("user");
    expect(r.city).toBe("Cairo");
    expect(r.confidence).toBe("high");
  });

  it("2. saved cache wins over locale/timezone/IP after user picked once", () => {
    // Seed the cache via a user pick.
    resolveRegion({ userPreferredCountry: "TR" });
    stubLocale("en-US");
    stubTimezone("America/New_York");
    const r = resolveRegion({ ipCountry: "MY" });
    expect(r.country).toBe("TR");
    expect(r.source).toBe("saved");
    expect(r.confidence).toBe("medium");
  });

  it("3. locale wins over timezone and IP when no user/saved", () => {
    stubLocale("ar-EG");
    stubTimezone("Asia/Kuala_Lumpur");
    const r = resolveRegion({ ipCountry: "GB" });
    expect(r.country).toBe("EG");
    expect(r.source).toBe("locale");
    expect(r.confidence).toBe("low");
  });

  it("4. timezone wins over IP when locale is unknown", () => {
    stubLocale("xx");
    stubTimezone("Africa/Cairo");
    const r = resolveRegion({ ipCountry: "GB" });
    expect(r.country).toBe("EG");
    expect(r.source).toBe("timezone");
  });

  it("5. IP wins when locale + timezone yield nothing", () => {
    stubLocale("xx");
    stubTimezone("Mars/Olympus");
    const r = resolveRegion({ ipCountry: "SG" });
    expect(r.country).toBe("SG");
    expect(r.source).toBe("ip");
    expect(r.confidence).toBe("medium");
  });

  it("6. default region is the final low-confidence fallback", () => {
    stubLocale("xx");
    stubTimezone("Mars/Olympus");
    const r = resolveRegion({ ipCountry: null });
    expect(r).toEqual(DEFAULT_REGION);
    expect(r.source).toBe("default");
    expect(r.confidence).toBe("low");
  });

  it("default region currency is sane for any default country", () => {
    expect(COUNTRY_CURRENCY[DEFAULT_REGION.country]).toBe(DEFAULT_REGION.currency);
  });

  it("low-confidence fallback flag: source==='default' && confidence==='low' is the trigger", () => {
    stubLocale("xx");
    stubTimezone("Mars/Olympus");
    const r = resolveRegion();
    const isLowConfidenceFallback = r.source === "default" && r.confidence === "low";
    expect(isLowConfidenceFallback).toBe(true);
  });

  it("non-default sources never trigger the low-confidence fallback flag", () => {
    stubLocale("ms");
    stubTimezone("Asia/Kuala_Lumpur");
    const r = resolveRegion();
    expect(r.source).not.toBe("default");
    const isLowConfidenceFallback = r.source === "default" && r.confidence === "low";
    expect(isLowConfidenceFallback).toBe(false);
  });
});
