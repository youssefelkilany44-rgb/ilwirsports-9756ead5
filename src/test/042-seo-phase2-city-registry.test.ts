import { describe, expect, it } from "vitest";
import { buildHreflangAlternates, countryForLegacyCitySlug } from "@/lib/seo-i18n";
import { parseSportCitySlug, SUPPORTED_CITY_SLUGS } from "@/lib/seo-public.functions";
import { localesForCountry } from "@/lib/locales";

/**
 * Phase-2 SEO expansion: register cities that have real public club data
 * beyond Malaysia/UK (Singapore, Jakarta, Dubai, Riyadh, Cairo, New York,
 * Sydney) so their locale city pages serve 200 with live content instead
 * of 410, and fix the two defects that blocked them:
 *
 *  1. countryForLegacyCitySlug collapsed every non-GB registered city to
 *     "MY", so /en-sg/football-singapore failed its market guard.
 *  2. x-default pointed at the un-prefixed /{sport}-{city} URL, which 410s
 *     for every city without a static route file (all GB cities, all
 *     non-KL/PJ/Subang MY cities). x-default must target a 200 page.
 */

const EXPANSION_CITIES: Array<{ slug: string; country: string }> = [
  { slug: "singapore", country: "SG" },
  { slug: "jakarta", country: "ID" },
  { slug: "dubai", country: "AE" },
  { slug: "riyadh", country: "SA" },
  { slug: "cairo", country: "EG" },
  { slug: "new-york", country: "US" },
  { slug: "sydney", country: "AU" },
];

describe("Spec042 phase-2 city registry expansion", () => {
  it("registers every expansion city and round-trips sport-city slugs", () => {
    for (const { slug } of EXPANSION_CITIES) {
      expect(SUPPORTED_CITY_SLUGS).toContain(slug);
      for (const sport of ["football", "badminton", "volleyball"]) {
        expect(parseSportCitySlug(`${sport}-${slug}`)).toEqual({
          sportSlug: sport,
          citySlug: slug,
        });
      }
    }
  });

  it("maps every expansion city to its real country, keeping legacy defaults", () => {
    for (const { slug, country } of EXPANSION_CITIES) {
      expect(countryForLegacyCitySlug(slug)).toBe(country);
    }
    // Legacy behaviour is unchanged: Malaysian cities stay MY and
    // unregistered slugs fall back to MY (pre-registry URLs were Malaysian).
    expect(countryForLegacyCitySlug("kuala-lumpur")).toBe("MY");
    expect(countryForLegacyCitySlug("london")).toBe("GB");
    expect(countryForLegacyCitySlug("atlantis")).toBe("MY");
  });

  it("advertises only the city's own market locales plus a served x-default", () => {
    for (const { slug, country } of EXPANSION_CITIES) {
      const expectedLocales = localesForCountry(country as never).map((l) => l.code);
      expect(expectedLocales.length).toBeGreaterThan(0);
      const alts = buildHreflangAlternates(`/football-${slug}`);
      expect(alts.map((a) => a.hrefLang).sort()).toEqual([...expectedLocales, "x-default"].sort());
      // Every advertised twin lives under its own locale segment.
      for (const alt of alts.filter((a) => a.hrefLang !== "x-default")) {
        expect(alt.href).toBe(
          `https://ilwirsports.app/${alt.hrefLang.toLowerCase()}/football-${slug}`,
        );
      }
      // x-default points at the market's first locale twin, not the
      // un-prefixed URL (which 410s for these cities).
      const xDefault = alts.find((a) => a.hrefLang === "x-default");
      expect(xDefault?.href).toBe(
        `https://ilwirsports.app/${expectedLocales[0].toLowerCase()}/football-${slug}`,
      );
    }
  });

  it("fixes the live 410 x-default on GB city pages", () => {
    const alts = buildHreflangAlternates("/football-london");
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/en-gb/football-london",
    );
  });

  it("keeps x-default on the static un-prefixed pages that actually serve", () => {
    const alts = buildHreflangAlternates("/futsal-kuala-lumpur");
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/futsal-kuala-lumpur",
    );
    expect(alts.map((a) => a.hrefLang).sort()).toEqual(["en-MY", "ms-MY", "x-default"]);
  });

  it("leaves non-city hreflang clusters untouched", () => {
    // Global 7-language cluster + root x-default for country-independent pages.
    const club = buildHreflangAlternates("/club/sample");
    expect(club).toHaveLength(8);
    expect(club.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/club/sample",
    );
    // No twin, no alternates.
    expect(buildHreflangAlternates("/store")).toEqual([]);
  });
});
