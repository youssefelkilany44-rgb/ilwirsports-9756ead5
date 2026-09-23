/**
 * The owner, twice: "the user map is not working... still like dead."
 *
 * It was not dead code — LiveViewGlobe is wired through GrowthAtlas into
 * /admin/users. The globe was empty because lookupCity was exact string
 * equality against a table with 11 Malaysian entries. Every user who typed
 * "KL", "Kuala Lumpur, Malaysia", or any Klang Valley suburb resolved to null
 * and was dropped from the map.
 */
import { describe, expect, it } from "vitest";
import {
  lookupCity,
  normalizeCity,
  normalizeCountryName,
  resolveCity,
  CITY_INDEX,
} from "@/lib/admin-cities";

describe("normalizeCity", () => {
  it("strips administrative tails, however many are stacked", () => {
    expect(normalizeCity("Bangi, Selangor, Malaysia")).toBe("bangi");
    expect(normalizeCity("Petaling Jaya, Selangor")).toBe("petaling jaya");
    expect(normalizeCity("Kuala Lumpur, Malaysia")).toBe("kuala lumpur");
  });

  it("normalises punctuation, case, accents and spacing", () => {
    expect(normalizeCity("  SHAH   ALAM ")).toBe("shah alam");
    expect(normalizeCity("Kota-Kinabalu")).toBe("kota kinabalu");
    expect(normalizeCity("Malacca")).toBe("malacca");
  });
});

describe("lookupCity", () => {
  it("still resolves the exact keys it always did", () => {
    expect(lookupCity("kuala lumpur")?.country).toBe("Malaysia");
    expect(lookupCity("Singapore")?.country).toBe("Singapore");
  });

  it("resolves how Malaysians actually write their city", () => {
    for (const input of ["KL", "kl", "K.L.", "Kuala Lumpur, Malaysia", "KLCC"]) {
      const c = lookupCity(input);
      expect(c, `unmapped: ${input}`).not.toBeNull();
      expect(c!.country).toBe("Malaysia");
    }
    expect(lookupCity("PJ")?.lat).toBeCloseTo(3.1073, 2);
    expect(lookupCity("JB")?.lat).toBeCloseTo(1.4927, 2);
    expect(lookupCity("Subang")?.country).toBe("Malaysia");
  });

  it("maps the Klang Valley towns people actually play in", () => {
    for (const town of [
      "Puchong",
      "Cheras",
      "Ampang",
      "Kajang",
      "Bangi",
      "Cyberjaya",
      "Putrajaya",
      "Klang",
      "Seri Kembangan",
      "Mont Kiara",
      "Bangsar",
      "Bukit Jalil",
    ]) {
      expect(lookupCity(town), `unmapped: ${town}`).not.toBeNull();
    }
  });

  it("covers every state capital", () => {
    for (const c of [
      "Seremban",
      "Kuantan",
      "Kota Bharu",
      "Kuala Terengganu",
      "Alor Setar",
      "Kangar",
      "Ipoh",
      "Kuching",
      "Kota Kinabalu",
      "Melaka",
      "Shah Alam",
      "George Town",
    ]) {
      expect(lookupCity(c), `unmapped capital: ${c}`).not.toBeNull();
    }
  });

  it("falls back to the most specific comma segment", () => {
    expect(lookupCity("Bangsar, Kuala Lumpur")?.lat).toBeCloseTo(3.1319, 2);
    // An unknown neighbourhood should still place the user in their city
    // rather than dropping them entirely.
    expect(lookupCity("Taman Melati, Setapak")).not.toBeNull();
  });

  it("canonicalizes aliases to one aggregation key", () => {
    expect(resolveCity("KL")?.key).toBe("kuala lumpur");
    expect(resolveCity("Kuala Lumpur, Malaysia")?.key).toBe("kuala lumpur");
    expect(resolveCity("Subang")?.key).toBe("subang jaya");
  });

  it("uses only an explicit Malaysian country signal for unmapped places", () => {
    expect(normalizeCountryName("MY")).toBe("Malaysia");
    expect(normalizeCountryName("Malaysia")).toBe("Malaysia");
    expect(normalizeCountryName("MYS")).toBe("Malaysia");
    expect(normalizeCountryName("Singapore")).toBeNull();
    expect(normalizeCountryName(null)).toBeNull();
  });

  it("returns null for input it genuinely cannot place", () => {
    // Honest failure matters: these are counted as "unmapped" and shown to
    // the admin as a number, not silently rounded into a nearby city.
    expect(lookupCity("asdfghjkl")).toBeNull();
    expect(lookupCity("")).toBeNull();
    expect(lookupCity(null)).toBeNull();
    expect(lookupCity(undefined)).toBeNull();
    expect(lookupCity("   ")).toBeNull();
  });

  it("never invents coordinates — every entry is a real lat/lng", () => {
    for (const [key, c] of Object.entries(CITY_INDEX)) {
      expect(Math.abs(c.lat), `${key} lat out of range`).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lng), `${key} lng out of range`).toBeLessThanOrEqual(180);
      expect(c.lat === 0 && c.lng === 0, `${key} is null island`).toBe(false);
      expect(c.country.length).toBeGreaterThan(1);
    }
  });

  it("maps far more of the home market than before", () => {
    const my = Object.values(CITY_INDEX).filter((c) => c.country === "Malaysia");
    // Was 11. This is the whole point of the fix, so lock the floor in.
    expect(my.length).toBeGreaterThanOrEqual(45);
  });
});
