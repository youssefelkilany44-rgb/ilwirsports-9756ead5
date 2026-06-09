/**
 * Smoke tests for the Phase-3 SEO taxonomy. Guards against accidental
 * regressions in the canonical-URL builders that every hub/cluster
 * route depends on.
 */
import { describe, it, expect } from "vitest";
import {
  SPORTS,
  COUNTRIES,
  getSport,
  getCountry,
  sportHubPath,
  sportCityPath,
  citySlug,
  inferCountryFromCity,
} from "@/lib/seo-taxonomy";

describe("seo-taxonomy", () => {
  it("ships all 18 sports and 20 countries", () => {
    expect(SPORTS.length).toBe(18);
    expect(COUNTRIES.length).toBe(20);
  });

  it("looks up sports + countries by slug/code", () => {
    expect(getSport("football")?.name).toBe("Football");
    expect(getSport("FOOTBALL")?.name).toBe("Football");
    expect(getSport("nope")).toBeUndefined();
    expect(getCountry("my")?.name).toBe("Malaysia");
    expect(getCountry("us")?.currency).toBe("USD");
  });

  it("keeps Malaysia on legacy flat URLs and uses /sports/ elsewhere", () => {
    expect(sportHubPath("football", "my")).toBe("/football-malaysia");
    expect(sportHubPath("padel", "sg")).toBe("/sports/padel/sg");
    expect(sportHubPath("badminton", "my")).toBe("/badminton-malaysia");
    expect(sportHubPath("bogus", "my")).toBeNull();
  });

  it("builds canonical sport×city paths", () => {
    expect(sportCityPath("football", "Kuala Lumpur", "my")).toBe("/football-kuala-lumpur");
    expect(sportCityPath("padel", "Subang", "my")).toBe("/padel-subang");
    expect(sportCityPath("tennis", "Dubai", "ae")).toBe("/sports/tennis/ae/dubai");
  });

  it("slugifies cities idempotently", () => {
    expect(citySlug("Kuala Lumpur")).toBe("kuala-lumpur");
    expect(citySlug("kuala-lumpur")).toBe("kuala-lumpur");
    expect(citySlug("São Paulo")).toBe("sao-paulo");
  });

  it("infers country from a city string", () => {
    expect(inferCountryFromCity("Kuala Lumpur")?.code).toBe("my");
    expect(inferCountryFromCity("Dubai Marina")?.code).toBe("ae");
    expect(inferCountryFromCity("Atlantis")).toBeNull();
    expect(inferCountryFromCity(null)).toBeNull();
  });
});
