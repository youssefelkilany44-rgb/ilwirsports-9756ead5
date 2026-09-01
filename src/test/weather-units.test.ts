import { describe, expect, it } from "vitest";
import {
  celsiusToFahrenheit,
  defaultUnitForLocale,
  formatTemp,
  formatWind,
} from "@/lib/weather-units";

/**
 * T063 — weather units (US12, FR-075/076, contract C4).
 *
 * The defect class being pinned: a bare `°` with no unit letter
 * (`WeatherCompanion.tsx:168` rendered `29°`) and a naked `—°` (`:219`).
 * Every non-null return here carries a unit token; every null returns the
 * em-dash WITH the unit.
 */

describe("formatTemp — every value carries a unit (FR-075)", () => {
  it("0°C metric renders 0°C and 32°F imperial", () => {
    expect(formatTemp(0, "metric")).toBe("0°C");
    expect(formatTemp(0, "imperial")).toBe("32°F");
  });

  it("29°C converts to 84°F", () => {
    expect(formatTemp(29, "metric")).toBe("29°C");
    expect(formatTemp(29, "imperial")).toBe("84°F");
  });

  it("null renders an em-dash WITH the unit, never a naked —°", () => {
    expect(formatTemp(null, "metric")).toBe("—°C");
    expect(formatTemp(null, "imperial")).toBe("—°F");
  });

  it("rounding is consistent between the two systems", () => {
    // 36.6°C → 37°C metric; imperial rounds the converted value (97.88 → 98°F)
    expect(formatTemp(36.6, "metric")).toBe("37°C");
    expect(formatTemp(36.6, "imperial")).toBe("98°F");
    // celsiusToFahrenheit agrees with formatTemp's imperial output
    expect(`${celsiusToFahrenheit(36.6)}°F`).toBe(formatTemp(36.6, "imperial"));
  });

  it("negative temperatures keep the sign and the unit", () => {
    expect(formatTemp(-5, "metric")).toBe("-5°C");
    expect(formatTemp(-5, "imperial")).toBe("23°F");
  });
});

describe("formatWind — every value carries a unit (FR-075)", () => {
  it("metric renders km/h, imperial renders mph", () => {
    expect(formatWind(5, "metric")).toBe("5 km/h");
    expect(formatWind(8.0467, "imperial")).toBe("5 mph");
    expect(formatWind(10, "imperial")).toBe("6 mph");
  });

  it("null renders an em-dash WITH the unit", () => {
    expect(formatWind(null, "metric")).toBe("— km/h");
    expect(formatWind(null, "imperial")).toBe("— mph");
  });
});

describe("defaultUnitForLocale — locale defaults (FR-076)", () => {
  it("resolves all seven supported locales to metric", () => {
    for (const locale of ["en", "ms", "ar", "id", "tr", "ur", "fr"]) {
      expect(defaultUnitForLocale(locale)).toBe("metric");
    }
  });

  it("resolves en-US to imperial and unknown/empty to metric", () => {
    expect(defaultUnitForLocale("en-US")).toBe("imperial");
    expect(defaultUnitForLocale("en-us")).toBe("imperial");
    expect(defaultUnitForLocale("xx")).toBe("metric");
    expect(defaultUnitForLocale(null)).toBe("metric");
    expect(defaultUnitForLocale(undefined)).toBe("metric");
  });
});
