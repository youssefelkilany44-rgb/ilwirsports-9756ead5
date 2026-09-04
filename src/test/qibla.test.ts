/**
 * Qibla math + false-precision policy (F2).
 */
import { describe, expect, it } from "vitest";
import {
  KAABA_LAT,
  KAABA_LNG,
  compassLabel,
  compassLabel16,
  formatQiblaDeg,
  isValidCoord,
  qiblaBearingDeg,
} from "@/lib/qibla";

describe("isValidCoord", () => {
  it("accepts a real coordinate", () => {
    expect(isValidCoord(3.139, 101.6869)).toBe(true);
  });
  it("rejects the 0,0 ocean default", () => {
    expect(isValidCoord(0, 0)).toBe(false);
  });
  it("rejects out-of-range, non-finite, and non-number values", () => {
    expect(isValidCoord(91, 10)).toBe(false);
    expect(isValidCoord(10, 181)).toBe(false);
    expect(isValidCoord(Number.NaN, 10)).toBe(false);
    expect(isValidCoord(Infinity, 10)).toBe(false);
    expect(isValidCoord("3.1" as unknown, 101)).toBe(false);
    expect(isValidCoord(null, null)).toBe(false);
  });
});

describe("qiblaBearingDeg", () => {
  it("points roughly WNW (~292°) from Kuala Lumpur", () => {
    const b = qiblaBearingDeg(3.139, 101.6869);
    expect(b).toBeGreaterThan(290);
    expect(b).toBeLessThan(294);
  });

  it("points roughly SE (~118°) from London", () => {
    const b = qiblaBearingDeg(51.5074, -0.1278);
    expect(b).toBeGreaterThan(115);
    expect(b).toBeLessThan(122);
  });

  it("returns a value in [0,360)", () => {
    for (const [lat, lng] of [
      [40.7128, -74.006], // NYC
      [-33.8688, 151.2093], // Sydney
      [35.6895, 139.6917], // Tokyo
    ]) {
      const b = qiblaBearingDeg(lat, lng);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(360);
    }
  });

  it("never emits more than one decimal place (no false precision)", () => {
    const b = qiblaBearingDeg(3.139, 101.6869);
    expect(Number.isInteger(b * 10)).toBe(true);
  });

  it("stays within one degree of published references in three cities (T046)", () => {
    const cases = [
      { city: "Kuala Lumpur", lat: 3.139, lng: 101.6869, reference: 292.5 },
      { city: "Cairo", lat: 30.0444, lng: 31.2357, reference: 136.1 },
      { city: "London", lat: 51.5074, lng: -0.1278, reference: 119.0 },
    ];
    const measured = cases.map((item) => ({
      ...item,
      bearing: qiblaBearingDeg(item.lat, item.lng),
      deviation: Math.abs(qiblaBearingDeg(item.lat, item.lng) - item.reference),
    }));
    console.log("T046_QIBLA_MEASUREMENTS", JSON.stringify(measured));
    for (const item of measured) expect(item.deviation, item.city).toBeLessThanOrEqual(1);
  });
});

describe("compass labels", () => {
  it("8-point label resolves cardinal directions", () => {
    expect(compassLabel(0)).toBe("N");
    expect(compassLabel(90)).toBe("E");
    expect(compassLabel(180)).toBe("S");
    expect(compassLabel(270)).toBe("W");
  });

  it("16-point label is finer than 8-point for WNW", () => {
    expect(compassLabel16(292.5)).toBe("WNW");
    expect(compassLabel16(0)).toBe("N");
    expect(compassLabel16(360)).toBe("N");
  });

  it("16-point label handles negative/overflow bearings", () => {
    expect(compassLabel16(-90)).toBe("W");
    expect(compassLabel16(450)).toBe("E");
  });
});

describe("formatQiblaDeg", () => {
  it("renders whole degrees plus a compass label", () => {
    expect(formatQiblaDeg(292.5)).toBe("293° WNW");
    expect(formatQiblaDeg(0)).toBe("0° N");
  });
  it("wraps values >= 360", () => {
    expect(formatQiblaDeg(360)).toBe("0° N");
  });
});

describe("Kaaba constants", () => {
  it("are the actual Kaaba, not the Mecca city centroid", () => {
    expect(KAABA_LAT).toBeCloseTo(21.4225, 4);
    expect(KAABA_LNG).toBeCloseTo(39.8262, 4);
  });
});
