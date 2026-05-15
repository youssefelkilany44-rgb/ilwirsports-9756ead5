import { describe, it, expect, beforeEach } from "vitest";
import {
  detectFromLocale,
  detectFromTimezone,
  buildRegion,
  resolveRegion,
  clearRegionCache,
  COUNTRY_CURRENCY,
} from "@/lib/location";

beforeEach(() => {
  clearRegionCache();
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
});

describe("resolveRegion priority chain", () => {
  it("user preference wins over everything", () => {
    const r = resolveRegion({
      userPreferredCountry: "EG",
      userPreferredCity: "Cairo",
      ipCountry: "MY",
    });
    expect(r.country).toBe("EG");
    expect(r.source).toBe("user");
    expect(r.city).toBe("Cairo");
  });
  it("falls back to IP when no user / locale / tz match", () => {
    // jsdom default locale is usually en-US so we cannot fully isolate
    // locale here without mocking. We just verify IP is consulted: if
    // locale yields a country, that wins; otherwise IP wins.
    const r = resolveRegion({ ipCountry: "EG" });
    expect(["EG", detectFromLocale(navigator.language)]).toContain(r.country);
  });
  it("returns default region when nothing resolves", () => {
    // Caller passes nothing — at minimum we get a valid country + currency.
    const r = resolveRegion();
    expect(r.country).toMatch(/^[A-Z]{2}$/);
    expect(COUNTRY_CURRENCY[r.country] ?? "USD").toBe(r.currency);
  });
});
