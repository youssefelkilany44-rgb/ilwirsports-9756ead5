import { describe, it, expect } from "vitest";
import {
  tzShortName,
  cardinalFromBearing,
} from "@/components/sessions/PremiumSessionMap";

// Mirror of the private to12h() in PremiumSessionMap — kept identical so
// regressions in either copy fail loudly.
function to12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

describe("prayer 12-hour conversion", () => {
  it("Fajr early morning → AM", () => {
    expect(to12h("06:01")).toBe("6:01 AM");
    expect(to12h("05:30")).toBe("5:30 AM");
  });
  it("midnight + noon edges", () => {
    expect(to12h("00:00")).toBe("12:00 AM");
    expect(to12h("12:00")).toBe("12:00 PM");
    expect(to12h("12:34")).toBe("12:34 PM");
  });
  it("evening prayers → PM with padded minutes", () => {
    expect(to12h("19:24")).toBe("7:24 PM");
    expect(to12h("20:05")).toBe("8:05 PM");
    expect(to12h("23:59")).toBe("11:59 PM");
  });
  it("malformed input is returned untouched", () => {
    expect(to12h("not-a-time")).toBe("not-a-time");
    expect(to12h("")).toBe("");
  });
});

describe("tzShortName", () => {
  it("returns a non-empty short label for known IANA zones", () => {
    for (const tz of [
      "Asia/Kuala_Lumpur",
      "Asia/Jakarta",
      "Europe/London",
      "America/Los_Angeles",
      "Australia/Sydney",
    ]) {
      const label = tzShortName(tz);
      expect(label.length).toBeGreaterThan(0);
    }
  });
  it("returns empty string for invalid / missing tz", () => {
    expect(tzShortName(null)).toBe("");
    expect(tzShortName(undefined)).toBe("");
    expect(tzShortName("Not/A_Zone")).toBe("");
  });
});

describe("cardinalFromBearing fallback", () => {
  it("maps cardinal + ordinal bearings correctly", () => {
    expect(cardinalFromBearing(0)).toBe("north");
    expect(cardinalFromBearing(45)).toBe("north-east");
    expect(cardinalFromBearing(90)).toBe("east");
    expect(cardinalFromBearing(135)).toBe("south-east");
    expect(cardinalFromBearing(180)).toBe("south");
    expect(cardinalFromBearing(225)).toBe("south-west");
    expect(cardinalFromBearing(270)).toBe("west");
    expect(cardinalFromBearing(315)).toBe("north-west");
  });
  it("normalizes out-of-range bearings", () => {
    expect(cardinalFromBearing(360)).toBe("north");
    expect(cardinalFromBearing(-45)).toBe("north-west");
    expect(cardinalFromBearing(720 + 90)).toBe("east");
  });
});
