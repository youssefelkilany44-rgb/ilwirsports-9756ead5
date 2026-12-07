import { describe, expect, it } from "vitest";
import { buildHreflangAlternates, countryForLegacyCitySlug } from "@/lib/seo-i18n";

/**
 * City-page hreflang + market-guard fixes (phase-2 plumbing, no registry
 * expansion: the candidate expansion cities turned out to be batch-seeded
 * club rows, so their pages stay 410 on purpose).
 *
 *  1. countryForLegacyCitySlug collapsed every non-GB city in the COUNTRIES
 *     registry to "MY". The registry is now authoritative; unrecognized
 *     slugs keep the legacy MY fallback. No behavior change for any city
 *     that can currently serve (only MY/GB slugs are registered).
 *
 *  2. x-default pointed at the un-prefixed /{sport}-{city} URL, which 410s
 *     for every city without a static route file — live defect on all GB
 *     city pages and all MY cities outside KL/PJ/Subang. x-default must
 *     target a 200 page: the market's first locale twin.
 */
describe("Spec042 city hreflang market guard", () => {
  it("maps registry cities to their real country, keeping legacy defaults", () => {
    // Currently servable cities (unchanged behavior).
    expect(countryForLegacyCitySlug("kuala-lumpur")).toBe("MY");
    expect(countryForLegacyCitySlug("petaling-jaya")).toBe("MY");
    expect(countryForLegacyCitySlug("london")).toBe("GB");
    expect(countryForLegacyCitySlug("edinburgh")).toBe("GB");
    // COUNTRIES-registry cities outside MY/GB resolve to their own market
    // instead of collapsing to MY (matters the moment such a city serves).
    expect(countryForLegacyCitySlug("singapore")).toBe("SG");
    expect(countryForLegacyCitySlug("jakarta")).toBe("ID");
    expect(countryForLegacyCitySlug("dubai")).toBe("AE");
    expect(countryForLegacyCitySlug("riyadh")).toBe("SA");
    expect(countryForLegacyCitySlug("cairo")).toBe("EG");
    expect(countryForLegacyCitySlug("new-york")).toBe("US");
    expect(countryForLegacyCitySlug("sydney")).toBe("AU");
    // Unknown slugs keep the legacy Malaysian fallback.
    expect(countryForLegacyCitySlug("atlantis")).toBe("MY");
  });

  it("fixes the live 410 x-default on GB city pages", () => {
    const alts = buildHreflangAlternates("/football-london");
    expect(alts.map((a) => a.hrefLang).sort()).toEqual(["en-GB", "x-default"]);
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/en-gb/football-london",
    );
  });

  it("fixes x-default on Malaysian city pages without a static route file", () => {
    // /futsal-penang has no static route file, so the un-prefixed URL 410s.
    const alts = buildHreflangAlternates("/futsal-penang");
    expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/en-my/futsal-penang",
    );
  });

  it("keeps x-default on the static un-prefixed pages that actually serve", () => {
    for (const slug of [
      "futsal-kuala-lumpur",
      "football-kuala-lumpur",
      "badminton-kuala-lumpur",
      "badminton-petaling-jaya",
      "padel-subang",
    ]) {
      const alts = buildHreflangAlternates(`/${slug}`);
      expect(alts.find((a) => a.hrefLang === "x-default")?.href).toBe(
        `https://ilwirsports.app/${slug}`,
      );
    }
  });

  it("leaves non-city hreflang clusters untouched", () => {
    const club = buildHreflangAlternates("/club/sample");
    expect(club).toHaveLength(8);
    expect(club.find((a) => a.hrefLang === "x-default")?.href).toBe(
      "https://ilwirsports.app/club/sample",
    );
    expect(buildHreflangAlternates("/store")).toEqual([]);
  });
});
