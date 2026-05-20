import { describe, it, expect } from "vitest";
import {
  buildGeocodeCascadeAttempts,
  stripPunctuation,
} from "@/lib/geocode-cascade";

describe("stripPunctuation", () => {
  it("strips parens and brackets and collapses whitespace", () => {
    expect(stripPunctuation("Sportizza (Setapak)")).toBe("Sportizza Setapak");
    expect(stripPunctuation("  Foo  [Bar]  ")).toBe("Foo Bar");
    expect(stripPunctuation(null)).toBe("");
    expect(stripPunctuation(undefined)).toBe("");
  });
});

describe("buildGeocodeCascadeAttempts", () => {
  it("returns most-specific → most-generic queries with parens stripped", () => {
    const out = buildGeocodeCascadeAttempts({
      name: "Sportizza (Setapak)",
      hint: "Jalan Genting Klang",
      city: "Kuala Lumpur",
      country: "MY",
    });
    // Most specific first
    expect(out[0]).toBe(
      "Sportizza Setapak, Jalan Genting Klang, Kuala Lumpur, MY",
    );
    // Includes name+city+country variant
    expect(out).toContain("Sportizza Setapak, Kuala Lumpur, MY");
    // Includes name+country variant
    expect(out).toContain("Sportizza Setapak, MY");
    // Hint-only fallback present
    expect(out).toContain("Jalan Genting Klang, Kuala Lumpur, MY");
    // Bare name is last fallback
    expect(out[out.length - 1]).toBe("Sportizza Setapak");
  });

  it("dedupes attempts when hint/city/country are missing", () => {
    const out = buildGeocodeCascadeAttempts({
      name: "Padel Hub",
      hint: "",
      city: "",
      country: "",
    });
    expect(out).toEqual(["Padel Hub"]);
  });

  it("skips empty hint variant cleanly", () => {
    const out = buildGeocodeCascadeAttempts({
      name: "Court 9",
      hint: null,
      city: "Singapore",
      country: "SG",
    });
    expect(out[0]).toBe("Court 9, Singapore, SG");
    expect(out.some((q) => q.includes(",  ,"))).toBe(false);
    expect(out[out.length - 1]).toBe("Court 9");
  });

  it("preserves order and produces 5–6 unique attempts in the full case", () => {
    const out = buildGeocodeCascadeAttempts({
      name: "Arena One",
      hint: "Old Klang Rd",
      city: "PJ",
      country: "MY",
    });
    expect(new Set(out).size).toBe(out.length);
    expect(out.length).toBeGreaterThanOrEqual(5);
  });
});
